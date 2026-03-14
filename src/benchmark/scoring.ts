import { CRITERIA } from '../data/criteria';
import { invertNegativeScores, JudgingResult } from './judge';

export interface TaskResult {
  promptId: string;
  iteration: number;
  seedIndex: number;
  /** Raw scores before inversion. */
  rawScores: Map<string, number>;
  /** Adjusted scores (negative criteria inverted). */
  adjustedScores: Map<string, number>;
  /** Average score for this task (0–20 scale). */
  averageScore: number;
  /** The judge's analysis text. */
  analysis: string;
  /** Model output text. */
  modelOutput: string;
}

export interface BenchmarkScores {
  /** Average score across all tasks (0–20 scale). */
  rubricScoreRaw: number;
  /** Scaled to 0–100. */
  eqbenchCreativeScore: number;
  /** Per-criterion average scores. */
  perCriterion: Map<string, number>;
  /** Number of tasks scored. */
  taskCount: number;
  /** Bootstrap 95% confidence interval, if computed. */
  ci95?: { low: number; high: number };
}

/**
 * Process a judging result into a full TaskResult.
 */
export function processJudgingResult(
  promptId: string,
  iteration: number,
  seedIndex: number,
  modelOutput: string,
  judgingResult: JudgingResult
): TaskResult {
  const adjustedScores = invertNegativeScores(judgingResult.scores);

  // Average all available adjusted scores
  let total = 0;
  let count = 0;
  for (const score of adjustedScores.values()) {
    total += score;
    count++;
  }
  const averageScore = count > 0 ? total / count : 0;

  return {
    promptId,
    iteration,
    seedIndex,
    rawScores: judgingResult.scores,
    adjustedScores,
    averageScore,
    analysis: judgingResult.analysis,
    modelOutput,
  };
}

/**
 * Aggregate multiple TaskResults into a final BenchmarkScores.
 */
export function aggregateScores(results: TaskResult[]): BenchmarkScores {
  if (results.length === 0) {
    return {
      rubricScoreRaw: 0,
      eqbenchCreativeScore: 0,
      perCriterion: new Map(),
      taskCount: 0,
    };
  }

  // Per-criterion accumulation
  const criterionTotals = new Map<string, { sum: number; count: number }>();

  for (const result of results) {
    for (const [name, score] of result.adjustedScores) {
      const entry = criterionTotals.get(name) || { sum: 0, count: 0 };
      entry.sum += score;
      entry.count++;
      criterionTotals.set(name, entry);
    }
  }

  const perCriterion = new Map<string, number>();
  for (const [name, { sum, count }] of criterionTotals) {
    perCriterion.set(name, sum / count);
  }

  // Overall average (0–20 scale)
  const allAverages = results.map(r => r.averageScore);
  const rubricScoreRaw = allAverages.reduce((a, b) => a + b, 0) / allAverages.length;

  // Scale to 0–100
  const eqbenchCreativeScore = rubricScoreRaw * 5.0;

  return {
    rubricScoreRaw: round(rubricScoreRaw, 2),
    eqbenchCreativeScore: round(eqbenchCreativeScore, 2),
    perCriterion,
    taskCount: results.length,
  };
}

/**
 * Bootstrap confidence interval for the overall score.
 * Resamples task results N times and computes 95% CI.
 */
export function bootstrapCI(
  results: TaskResult[],
  nIterations: number = 500
): { low: number; high: number } {
  if (results.length < 2) {
    const score = results.length === 1 ? results[0].averageScore * 5 : 0;
    return { low: score, high: score };
  }

  const bootstrapScores: number[] = [];

  for (let i = 0; i < nIterations; i++) {
    // Resample with replacement
    const sample: TaskResult[] = [];
    for (let j = 0; j < results.length; j++) {
      const idx = Math.floor(Math.random() * results.length);
      sample.push(results[idx]);
    }

    // Compute score for this sample
    const avg = sample.reduce((sum, r) => sum + r.averageScore, 0) / sample.length;
    bootstrapScores.push(avg * 5.0); // Scale to 0–100
  }

  // Sort and pick 2.5th and 97.5th percentiles
  bootstrapScores.sort((a, b) => a - b);
  const lowIdx = Math.floor(bootstrapScores.length * 0.025);
  const highIdx = Math.floor(bootstrapScores.length * 0.975);

  return {
    low: round(bootstrapScores[lowIdx], 2),
    high: round(bootstrapScores[highIdx], 2),
  };
}

function round(n: number, digits: number): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}
