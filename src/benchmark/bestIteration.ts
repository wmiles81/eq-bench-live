/**
 * Best-iteration selection: picks the top-scoring iteration per prompt.
 * Matches upstream's pick_best_iteration_for_each_prompt_model().
 */

import { StoredTask } from './storage';

export interface BestIteration {
  promptId: string;
  iteration: number;
  seedIndex: number;
  averageScore: number;
  modelOutput: string;
}

/**
 * From a list of stored tasks, pick the iteration with the highest
 * average score for each prompt.
 */
export function pickBestIterations(tasks: StoredTask[]): Map<string, BestIteration> {
  const byPrompt = new Map<string, StoredTask[]>();

  for (const task of tasks) {
    const list = byPrompt.get(task.promptId) || [];
    list.push(task);
    byPrompt.set(task.promptId, list);
  }

  const best = new Map<string, BestIteration>();

  for (const [promptId, promptTasks] of byPrompt) {
    let bestTask: StoredTask | null = null;
    let bestScore = -Infinity;

    for (const t of promptTasks) {
      if (t.averageScore > bestScore) {
        bestScore = t.averageScore;
        bestTask = t;
      }
    }

    if (bestTask) {
      best.set(promptId, {
        promptId,
        iteration: bestTask.iteration,
        seedIndex: bestTask.seedIndex,
        averageScore: bestTask.averageScore,
        modelOutput: bestTask.modelOutput,
      });
    }
  }

  return best;
}

/**
 * Get best model outputs as a simple map of promptId → output text.
 * Useful for feeding into pairwise comparisons.
 */
export function getBestOutputs(tasks: StoredTask[]): Map<string, string> {
  const best = pickBestIterations(tasks);
  const outputs = new Map<string, string>();
  for (const [promptId, iter] of best) {
    outputs.set(promptId, iter.modelOutput);
  }
  return outputs;
}
