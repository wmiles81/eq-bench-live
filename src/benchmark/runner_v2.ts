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
  /** Number of concurrent requests (default: 4). */
  concurrency?: number;
}

interface PendingTask {
  promptId: string;
  prompt: WritingPrompt;
  iter: number;
  seedIndex: number;
  fullPrompt: string;
}

/**
 * Run the full creative writing benchmark with parallel processing.
 * Processes multiple prompts concurrently for faster execution.
 */
export async function runBenchmark(config: RunConfig): Promise<StoredRun | undefined> {
  const prompts = loadPrompts();
  const promptIds = config.promptIds || Object.keys(prompts);
  const concurrency = config.concurrency || 4;

  // Build the full task queue
  const queue: PendingTask[] = [];
  for (const promptId of promptIds) {
    const prompt = prompts[promptId];
    if (!prompt) { continue; }

    for (let iter = 0; iter < config.iterations; iter++) {
      const seedIndex = iter % prompt.seed_modifiers.length;
      const fullPrompt = buildPromptWithSeed(prompt, seedIndex);
      queue.push({ promptId, prompt, iter, seedIndex, fullPrompt });
    }
  }

  const totalTasks = queue.length;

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

      progress.report({
        message: `[0/${totalTasks}] Starting (${concurrency}x parallel)…`,
      });

      // Process the queue in parallel batches
      let queueIndex = 0;

      while (queueIndex < queue.length) {
        if (token.isCancellationRequested) {
          vscode.window.showWarningMessage('Benchmark cancelled.');
          return undefined;
        }

        // Take next batch
        const batchSize = Math.min(concurrency, queue.length - queueIndex);
        const batch = queue.slice(queueIndex, queueIndex + batchSize);
        queueIndex += batchSize;

        // Run batch concurrently
        const batchPromises = batch.map(async (task) => {
          try {
            // Show which tasks are running in parallel
            progress.report({
              message: `[${completed}/${totalTasks}] ⚡${concurrency}x parallel — generating "${task.prompt.title}"…`,
            });

            // Phase 1: Generate
            const modelOutput = await generateWithRetry(config, task.fullPrompt, token);

            if (token.isCancellationRequested) { return; }

            progress.report({
              message: `[${completed}/${totalTasks}] ⚡${concurrency}x parallel — judging "${task.prompt.title}"…`,
            });

            // Phase 2: Judge
            const judgingResult = await judgeWithRubric(
              task.fullPrompt,
              modelOutput,
              {
                apiKey: config.apiKey,
                apiUrl: config.apiUrl,
                model: config.judgeModel,
              }
            );

            // Phase 3: Score
            const taskResult = processJudgingResult(
              task.promptId, task.iter, task.seedIndex, modelOutput, judgingResult
            );

            // Update progress as each individual task finishes
            completed++;
            progress.report({
              message: `[${completed}/${totalTasks}] ⚡${concurrency}x parallel — done "${task.prompt.title}"`,
              increment: (1 / totalTasks) * 100,
            });

            return { taskResult, task };
          } catch (err: any) {
            completed++;
            vscode.window.showWarningMessage(
              `Failed on "${task.prompt.title}" iter ${task.iter + 1}: ${err?.message || err}`
            );
            return undefined;
          }
        });

        const batchResults = await Promise.all(batchPromises);

        // Collect results
        for (const result of batchResults) {
          if (result?.taskResult) {
            results.push(result.taskResult);
            storedTasks.push(taskResultToStored(result.taskResult));
          }
        }
      }

      if (token.isCancellationRequested) { return undefined; }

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
