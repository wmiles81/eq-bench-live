import * as vscode from 'vscode';
import { loadPrompts, buildPromptWithSeed, WritingPrompt } from '../data/prompts';
import { generate } from './generator';
import { judgeWithRubric } from './judge';
import { processJudgingResult, aggregateScores, bootstrapCI, TaskResult } from './scoring';
import {
  saveRun, generateRunId, StoredRun, StoredTask,
} from './storage';

export interface RunConfig {
  apiKey: string;
  apiUrl?: string;
  testModel: string;
  judgeModel: string;
  iterations: number;
  /** If set, run only these prompt IDs. Otherwise run all. */
  promptIds?: string[];
}

/**
 * Run the full creative writing benchmark.
 * Shows progress in VS Code and supports cancellation.
 */
export async function runBenchmark(config: RunConfig): Promise<StoredRun | undefined> {
  const prompts = loadPrompts();
  const promptIds = config.promptIds || Object.keys(prompts);
  const totalTasks = promptIds.length * config.iterations;

  return vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Eq Bench Live: Running benchmark',
      cancellable: true,
    },
    async (progress, token) => {
      const runId = generateRunId(config.testModel);
      const results: TaskResult[] = [];
      const storedTasks: StoredTask[] = [];
      let completed = 0;

      for (const promptId of promptIds) {
        const prompt = prompts[promptId];
        if (!prompt) { continue; }

        for (let iter = 0; iter < config.iterations; iter++) {
          if (token.isCancellationRequested) {
            vscode.window.showWarningMessage('Benchmark cancelled.');
            return undefined;
          }

          const seedIndex = iter % prompt.seed_modifiers.length;
          const fullPrompt = buildPromptWithSeed(prompt, seedIndex);

          progress.report({
            message: `[${completed + 1}/${totalTasks}] "${prompt.title}" (iter ${iter + 1})`,
            increment: 0,
          });

          try {
            // Phase 1: Generate
            const modelOutput = await generateWithRetry(
              config, fullPrompt, token
            );

            if (token.isCancellationRequested) { return undefined; }

            // Phase 2: Judge
            const judgingResult = await judgeWithRubric(
              fullPrompt,
              modelOutput,
              {
                apiKey: config.apiKey,
                apiUrl: config.apiUrl,
                model: config.judgeModel,
              }
            );

            // Phase 3: Score
            const taskResult = processJudgingResult(
              promptId, iter, seedIndex, modelOutput, judgingResult
            );
            results.push(taskResult);

            storedTasks.push(taskResultToStored(taskResult));
          } catch (err: any) {
            vscode.window.showWarningMessage(
              `Failed on "${prompt.title}" iter ${iter + 1}: ${err?.message || err}`
            );
          }

          completed++;
          progress.report({ increment: (1 / totalTasks) * 100 });
        }
      }

      // Aggregate final scores
      const finalScores = aggregateScores(results);
      const ci = bootstrapCI(results, 500);
      finalScores.ci95 = ci;

      // Build and save the run
      const run: StoredRun = {
        id: runId,
        model: config.testModel,
        judgeModel: config.judgeModel,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        iterations: config.iterations,
        tasks: storedTasks,
        scores: {
          rubricScoreRaw: finalScores.rubricScoreRaw,
          eqbenchCreativeScore: finalScores.eqbenchCreativeScore,
          perCriterion: Object.fromEntries(finalScores.perCriterion),
          ci95: finalScores.ci95,
        },
      };

      await saveRun(run);

      vscode.window.showInformationMessage(
        `Benchmark complete! Score: ${finalScores.eqbenchCreativeScore.toFixed(1)}/100 ` +
        `(CI: ${ci.low.toFixed(1)}–${ci.high.toFixed(1)})`
      );

      return run;
    }
  );
}

/** Generate with retry (up to 3 attempts). */
async function generateWithRetry(
  config: RunConfig,
  prompt: string,
  token: vscode.CancellationToken,
  maxRetries: number = 3,
  minLength: number = 500
): Promise<string> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (token.isCancellationRequested) {
      throw new Error('Cancelled');
    }

    const output = await generate({
      apiKey: config.apiKey,
      apiUrl: config.apiUrl,
      model: config.testModel,
      prompt,
      temperature: 0.7,
      minP: 0.1,
    });

    if (output.length >= minLength) {
      return output;
    }

    // Short output — retry with a note
    if (attempt < maxRetries - 1) {
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  throw new Error('Generated output too short after retries');
}

/** Convert a TaskResult (with Maps) to a StoredTask (with plain objects). */
function taskResultToStored(result: TaskResult): StoredTask {
  return {
    promptId: result.promptId,
    iteration: result.iteration,
    seedIndex: result.seedIndex,
    modelOutput: result.modelOutput,
    rawScores: Object.fromEntries(result.rawScores),
    adjustedScores: Object.fromEntries(result.adjustedScores),
    averageScore: result.averageScore,
    analysis: result.analysis,
  };
}
