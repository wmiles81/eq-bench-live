/**
 * Import historical benchmark data from upstream EQ-Bench Creative Writing Benchmark.
 * Loads full run data (model outputs + scores) from bundled creative_bench_runs.json
 * and seeds the ELO ladder with reference ratings + stores outputs for offline pairwise.
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { HISTORICAL_SCORES } from '../data/historicalScores';
import { loadLadder, saveLadder } from '../elo/ladder';
import { saveRun, StoredRun, StoredTask, generateRunId } from './storage';

/** Shape of upstream creative_bench_runs.json */
interface UpstreamRun {
  test_model: string;
  judge_model: string;
  start_time: string;
  status: string;
  creative_tasks: Record<string, Record<string, UpstreamTask>>;
}

interface UpstreamTask {
  prompt_id: string;
  base_prompt: string;
  status: string;
  results_by_modifier: Record<string, {
    model_output?: string;
    judge_scores?: Record<string, number>;
    analysis?: string;
  }>;
}

/** Negative criteria that need score inversion (20 - score). */
const NEGATIVE_CRITERIA = [
  'Overwrought/Purple Prose',
  'Unsurprising/Predictable Structure, Dialogue, Narrative',
  'Amateurish',
  'Clunky Prose',
  'Incongruent Ending Positivity',
  'Unearned Transformations',
  'Shallow Resolution',
  'Simplistic Moralizing',
  'Profundity Over Substance',
];

/**
 * Register the import command.
 */
export function registerImportCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.importLeaderboard', async () => {
      const choice = await vscode.window.showQuickPick(
        [
          { label: 'Quick Import (scores only)', description: '89 models — seeds ELO ladder with reference ratings', value: 'scores' },
          { label: 'Full Import (scores + outputs)', description: '89 models with full generated text — enables offline pairwise comparisons', value: 'full' },
        ],
        { placeHolder: 'Choose import mode' }
      );
      if (!choice) { return; }

      if (choice.value === 'scores') {
        await importScoresOnly();
      } else {
        await importFullData(context);
      }
    })
  );
}

/**
 * Quick import: just seed the ladder with scores.
 */
async function importScoresOnly(): Promise<void> {
  const ladder = await loadLadder();
  let added = 0;
  let skipped = 0;

  for (const entry of HISTORICAL_SCORES) {
    if (ladder.ratings[entry.model]) { skipped++; continue; }
    const mu = 15 + (entry.eqbenchCreativeScore / 100) * 23;
    ladder.ratings[entry.model] = { mu, sigma: 10 };
    added++;
  }

  await saveLadder(ladder);
  vscode.window.showInformationMessage(
    `Imported ${added} reference models (${skipped} already in ladder).`
  );
}

/**
 * Full import: load creative_bench_runs.json, extract outputs + scores,
 * save as StoredRuns, and seed the ELO ladder.
 */
async function importFullData(context: vscode.ExtensionContext): Promise<void> {
  const jsonPath = path.join(context.extensionPath, 'resources', 'creative_bench_runs.json');

  if (!fs.existsSync(jsonPath)) {
    vscode.window.showErrorMessage(
      `creative_bench_runs.json not found at ${jsonPath}. ` +
      `The full data file may not be bundled in this build.`
    );
    return;
  }

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Importing EQ-Bench leaderboard data…',
      cancellable: true,
    },
    async (progress, token) => {
      progress.report({ message: 'Loading data file (this may take a moment)…' });

      // Read and parse the large JSON file
      const raw = fs.readFileSync(jsonPath, 'utf-8');
      const data: Record<string, UpstreamRun> = JSON.parse(raw);

      const runKeys = Object.keys(data);
      let imported = 0;
      let skipped = 0;

      for (let i = 0; i < runKeys.length; i++) {
        if (token.isCancellationRequested) {
          vscode.window.showWarningMessage(`Import cancelled after ${imported} models.`);
          return;
        }

        const key = runKeys[i];
        const upstreamRun = data[key];

        progress.report({
          message: `Importing ${upstreamRun.test_model} [${i + 1}/${runKeys.length}]`,
          increment: (1 / runKeys.length) * 100,
        });

        // Convert upstream format to our StoredRun format
        const tasks: StoredTask[] = [];

        for (const [iterKey, prompts] of Object.entries(upstreamRun.creative_tasks)) {
          const iteration = parseInt(iterKey, 10) || 1;

          for (const [promptId, task] of Object.entries(prompts)) {
            if (task.status !== 'completed' && task.status !== 'judged') { continue; }

            for (const [modifier, block] of Object.entries(task.results_by_modifier || {})) {
              if (!block.judge_scores || !block.model_output) { continue; }

              const rawScores: Record<string, number> = {};
              const adjustedScores: Record<string, number> = {};
              const vals: number[] = [];

              for (const [criterion, score] of Object.entries(block.judge_scores)) {
                if (typeof score !== 'number') { continue; }
                rawScores[criterion] = score;
                const adjusted = NEGATIVE_CRITERIA.includes(criterion) ? (20 - score) : score;
                if (adjusted <= 20) {
                  adjustedScores[criterion] = adjusted;
                  vals.push(adjusted);
                }
              }

              if (vals.length > 0) {
                tasks.push({
                  promptId,
                  iteration,
                  seedIndex: 0,
                  modelOutput: block.model_output,
                  rawScores,
                  adjustedScores,
                  averageScore: vals.reduce((a, b) => a + b, 0) / vals.length,
                  analysis: block.analysis || '',
                });
              }
            }
          }
        }

        if (tasks.length === 0) { skipped++; continue; }

        // Calculate aggregate scores
        const avgScore = tasks.reduce((s, t) => s + t.averageScore, 0) / tasks.length;
        const perCriterion: Record<string, number> = {};
        const criterionCounts: Record<string, number> = {};

        for (const t of tasks) {
          for (const [c, s] of Object.entries(t.adjustedScores)) {
            perCriterion[c] = (perCriterion[c] || 0) + s;
            criterionCounts[c] = (criterionCounts[c] || 0) + 1;
          }
        }
        for (const c of Object.keys(perCriterion)) {
          perCriterion[c] = perCriterion[c] / criterionCounts[c];
        }

        const run: StoredRun = {
          id: `imported_${upstreamRun.test_model.replace(/[^a-zA-Z0-9]/g, '-')}`,
          model: upstreamRun.test_model,
          judgeModel: upstreamRun.judge_model || 'anthropic/claude-sonnet-4',
          startedAt: upstreamRun.start_time || new Date().toISOString(),
          completedAt: upstreamRun.start_time || new Date().toISOString(),
          iterations: Object.keys(upstreamRun.creative_tasks).length,
          tasks,
          scores: {
            rubricScoreRaw: avgScore,
            eqbenchCreativeScore: avgScore * 5,
            perCriterion,
          },
        };

        await saveRun(run);
        imported++;
      }

      // Also seed the ELO ladder
      await importScoresOnly();

      vscode.window.showInformationMessage(
        `Full import complete! ${imported} models with outputs (${skipped} skipped). ` +
        `Runs saved to .eq-bench/runs/ for offline pairwise comparisons.`
      );
    }
  );
}
