/**
 * ELO runner: orchestrates the full ELO pipeline.
 *
 * 1. Run rubric benchmark → get rubric score
 * 2. Infer initial ELO from rubric score
 * 3. Insert into ladder at estimated position
 * 4. Loop through sampling schedule stages
 * 5. For each stage: select matchups → judge pairwise → update TrueSkill
 * 6. Check convergence, repeat if needed
 */

import * as vscode from 'vscode';
import { loadPrompts, WritingPrompt } from '../data/prompts';
import { pickBestIterations, BestIteration } from '../benchmark/bestIteration';
import { runComparison } from '../pairwise/comparisonRunner';
import {
  SAMPLING_SCHEDULE, MAX_STAGE_LOOPS,
  selectMatchups, hasConverged, normalizeToElo,
  MatchupSelection
} from './eloScheduler';
import {
  Rating, createRating, updateRatings, processMatches,
  rankModels, MatchResult
} from './trueSkill';
import { loadLadder, saveLadder, LadderData } from './ladder';
import { StoredRun, loadAllRuns } from '../benchmark/storage';

export interface EloPipelineConfig {
  apiKey: string;
  apiUrl?: string;
  testModel: string;
  judgeModel: string;
  /** Pre-computed benchmark run to use. If not provided, user must have run a benchmark first. */
  runId?: string;
}

export interface EloPipelineResult {
  testModel: string;
  rawRating: Rating;
  normalizedElo: number;
  rank: number;
  totalModels: number;
  stagesCompleted: number;
  matchupsPlayed: number;
}

/**
 * Run the full ELO pipeline for a test model.
 */
export async function runEloPipeline(
  config: EloPipelineConfig
): Promise<EloPipelineResult | undefined> {

  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Eq Bench Live: ELO Pipeline',
      cancellable: true,
    },
    async (progress, token) => {
      // 1. Load existing ladder and benchmark data
      const ladder = await loadLadder();
      const ratings = new Map<string, Rating>();

      // Restore existing ratings from ladder
      for (const [modelId, r] of Object.entries(ladder.ratings)) {
        ratings.set(modelId, r as Rating);
      }

      // 2. Get the test model's benchmark run (best iterations)
      progress.report({ message: 'Loading benchmark data…' });

      const allRuns = await loadAllRuns();
      const testRuns = allRuns.filter(r => r.model === config.testModel);

      if (testRuns.length === 0) {
        vscode.window.showErrorMessage(
          `No benchmark runs found for ${config.testModel}. Run a full benchmark first.`
        );
        return undefined;
      }

      // Use the most recent run
      const latestRun = testRuns[testRuns.length - 1];
      const bestIters = pickBestIterations(latestRun.tasks);

      if (bestIters.size === 0) {
        vscode.window.showErrorMessage('No scored tasks found in benchmark run.');
        return undefined;
      }

      // 3. Initialize rating for test model if new
      if (!ratings.has(config.testModel)) {
        // Infer initial position from rubric score
        const rubricScore = latestRun.scores?.eqbenchCreativeScore ?? 50;
        // Linear mapping: score 50 → mu 25, score 80 → mu 35
        const initialMu = 15 + (rubricScore / 100) * 20;
        ratings.set(config.testModel, createRating(initialMu, 25 / 3));
      }

      // 4. Run through sampling schedule stages
      const prompts = loadPrompts();
      const allPromptIds = Object.keys(prompts);
      let matchupsPlayed = 0;
      let stagesCompleted = 0;
      const comparedModels = new Set<string>();

      for (let si = 0; si < SAMPLING_SCHEDULE.length; si++) {
        if (token.isCancellationRequested) {
          vscode.window.showWarningMessage('ELO pipeline cancelled.');
          return undefined;
        }

        const stage = SAMPLING_SCHEDULE[si];
        progress.report({
          message: `Stage ${si + 1}/${SAMPLING_SCHEDULE.length}: selecting matchups…`,
        });

        // Loop within stage until convergence or max loops
        for (let loop = 0; loop < MAX_STAGE_LOOPS; loop++) {
          if (token.isCancellationRequested) { return undefined; }

          const prevRatings = new Map(ratings);

          // Select matchups
          const matchups = selectMatchups(
            ratings, config.testModel, stage, allPromptIds, comparedModels
          );

          if (matchups.length === 0) { break; }

          // Run pairwise comparisons
          for (let mi = 0; mi < matchups.length; mi++) {
            if (token.isCancellationRequested) { return undefined; }

            const matchup = matchups[mi];
            progress.report({
              message: `Stage ${si + 1}/${SAMPLING_SCHEDULE.length}: ` +
                `comparing vs ${shortModel(matchup.neighborModel)} [${mi + 1}/${matchups.length}]`,
              increment: (1 / (SAMPLING_SCHEDULE.length * MAX_STAGE_LOOPS * matchups.length)) * 100,
            });

            // Get best output for the prompt from the test model
            const promptId = matchup.promptIds[0];
            const bestIter = bestIters.get(promptId);
            if (!bestIter) { continue; }

            try {
              const result = await runComparison({
                apiKey: config.apiKey,
                apiUrl: config.apiUrl,
                modelA: config.testModel,
                modelB: matchup.neighborModel,
                judgeModel: config.judgeModel,
                prompt: prompts[promptId]?.writing_prompt || '',
                maxOutputChars: 4000,
              });

              // Record match result
              const matchResult: MatchResult = {
                winnerModelId: result.overallWinner === 'A' ? config.testModel : matchup.neighborModel,
                loserModelId: result.overallWinner === 'A' ? matchup.neighborModel : config.testModel,
                disparity: Math.max(result.winsA, result.winsB) - Math.min(result.winsA, result.winsB),
              };

              // Handle ties: slight advantage to higher-rated model
              if (result.overallWinner === 'tie') {
                const testRating = ratings.get(config.testModel)!;
                const neighborRating = ratings.get(matchup.neighborModel) || createRating();
                matchResult.winnerModelId = testRating.mu >= neighborRating.mu
                  ? config.testModel : matchup.neighborModel;
                matchResult.loserModelId = matchResult.winnerModelId === config.testModel
                  ? matchup.neighborModel : config.testModel;
                matchResult.disparity = 1;
              }

              // Ensure neighbor has a rating
              if (!ratings.has(matchup.neighborModel)) {
                ratings.set(matchup.neighborModel, createRating());
              }

              // Update ratings
              const updated = processMatches(ratings, [matchResult]);
              for (const [model, rating] of updated) {
                ratings.set(model, rating);
              }

              comparedModels.add(matchup.neighborModel);
              matchupsPlayed++;

              // Also record in ladder
              ladder.matches.push({
                winner: matchResult.winnerModelId,
                loser: matchResult.loserModelId,
                disparity: matchResult.disparity ?? 1,
                promptId: promptId,
                timestamp: new Date().toISOString(),
              });

            } catch (err: any) {
              vscode.window.showWarningMessage(
                `Matchup failed vs ${matchup.neighborModel}: ${err?.message || err}`
              );
            }
          }

          // Check convergence
          if (hasConverged(prevRatings, ratings, config.testModel)) {
            break;
          }
        }

        stagesCompleted++;
      }

      // 5. Compute final normalized ELO
      const normalizedElos = normalizeToElo(ratings);

      // 6. Save updated ladder
      const ranked = rankModels(ratings);

      // Update ratings in ladder
      ladder.ratings = {};
      for (const [model, rating] of ratings) {
        ladder.ratings[model] = { mu: rating.mu, sigma: rating.sigma };
      }

      await saveLadder(ladder);

      // 7. Report result
      const rank = ranked.findIndex(r => r.modelId === config.testModel) + 1;
      const normalizedElo = normalizedElos.get(config.testModel) ?? 0;

      vscode.window.showInformationMessage(
        `ELO complete! ${shortModel(config.testModel)}: ` +
        `ELO ${normalizedElo} (rank ${rank}/${ranked.length}, ${matchupsPlayed} matchups)`
      );

      return {
        testModel: config.testModel,
        rawRating: ratings.get(config.testModel)!,
        normalizedElo,
        rank,
        totalModels: ranked.length,
        stagesCompleted,
        matchupsPlayed,
      };
    }
  );
}

function shortModel(model: string): string {
  const parts = model.split('/');
  return parts[parts.length - 1];
}
