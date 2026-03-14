/**
 * ELO matchup scheduler: selects neighbor models for pairwise comparisons.
 * Implements upstream's multi-stage sampling schedule with convergence detection.
 *
 * Source: creative-writing-bench/core/elo_config_cw.py + elo.py
 */

import { Rating, conservativeRating, rankModels } from './trueSkill';

/** Sampling schedule stage: [neighborRadii, samplesPerTier] */
export type SamplingStage = {
  /** Rank radii to sample from. null = whole ladder. */
  radii: (number | null)[];
  /** Number of samples from the closest tier. Halves for each wider radius. */
  samples: number;
};

/** Upstream's 4-stage sampling schedule. */
export const SAMPLING_SCHEDULE: SamplingStage[] = [
  { radii: [null], samples: 10 },         // Stage 1: sparse anchors across whole ladder
  { radii: [1, 2, 3], samples: 4 },       // Stage 2: first zoom-in
  { radii: [1, 2, 3], samples: 8 },       // Stage 2b: tighter
  { radii: [1, 2, 3], samples: 16 },      // Stage 2c: tighter still
  { radii: [1, 2, 3], samples: 48 },      // Stage 3: comprehensive
];

export const MAX_STAGE_LOOPS = 4;

/** Anchor models for ELO normalization. */
export const ANCHOR_MODELS: Record<string, number> = {
  'deepseek/deepseek-r1': 1500,
  'meta-llama/llama-3.2-1b-instruct': 200,
};

/** Prompt IDs to exclude from ELO matchups (upstream config). */
export const IGNORE_PROMPTS_FOR_ELO = ['5', '16', '20', '21', '26', '28', '30'];

export interface MatchupSelection {
  neighborModel: string;
  promptIds: string[];
}

/**
 * Select matchup opponents for a test model at a given stage.
 * Returns a list of neighbor models with prompt IDs to compare on.
 */
export function selectMatchups(
  ratings: Map<string, Rating>,
  testModel: string,
  stage: SamplingStage,
  allPromptIds: string[],
  existingMatchups: Set<string> = new Set()
): MatchupSelection[] {
  const ranked = rankModels(ratings);
  const testIdx = ranked.findIndex(r => r.modelId === testModel);

  // Filter out prompts that upstream ignores
  const eligiblePrompts = allPromptIds.filter(
    id => !IGNORE_PROMPTS_FOR_ELO.includes(id.split('_')[0])
  );

  if (testIdx === -1 || ranked.length < 2) { return []; }

  const selections: MatchupSelection[] = [];

  for (let ri = 0; ri < stage.radii.length; ri++) {
    const radius = stage.radii[ri];
    // Samples halve for each wider radius tier
    const tierSamples = Math.max(1, Math.floor(stage.samples / Math.pow(2, ri)));

    let candidates: string[];

    if (radius === null) {
      // Whole ladder (excluding self)
      candidates = ranked
        .filter(r => r.modelId !== testModel)
        .map(r => r.modelId);
    } else {
      // Within ±radius ranks
      candidates = [];
      for (let offset = -radius; offset <= radius; offset++) {
        if (offset === 0) { continue; }
        const idx = testIdx + offset;
        if (idx >= 0 && idx < ranked.length) {
          candidates.push(ranked[idx].modelId);
        }
      }
    }

    // Remove already-compared models
    candidates = candidates.filter(c => !existingMatchups.has(c));

    // Sample up to tierSamples
    const sampled = shuffle(candidates).slice(0, tierSamples);

    for (const neighbor of sampled) {
      // Pick a random prompt for this matchup
      const promptId = eligiblePrompts[Math.floor(Math.random() * eligiblePrompts.length)];
      selections.push({ neighborModel: neighbor, promptIds: [promptId] });
    }
  }

  return selections;
}

/**
 * Check if the test model's rank has stabilized between two consecutive solves.
 */
export function hasConverged(
  prevRatings: Map<string, Rating>,
  currRatings: Map<string, Rating>,
  testModel: string
): boolean {
  const prevRanked = rankModels(prevRatings);
  const currRanked = rankModels(currRatings);

  const prevIdx = prevRanked.findIndex(r => r.modelId === testModel);
  const currIdx = currRanked.findIndex(r => r.modelId === testModel);

  // Converged if rank hasn't changed
  return prevIdx === currIdx;
}

/**
 * Normalize raw TrueSkill ratings to ELO scale using anchor models.
 * Linear mapping: anchor_low → 200, anchor_high → 1500.
 */
export function normalizeToElo(
  ratings: Map<string, Rating>
): Map<string, number> {
  const normalized = new Map<string, number>();

  // Find anchor model ratings
  let anchorLow: number | null = null;
  let anchorHigh: number | null = null;

  for (const [model, targetElo] of Object.entries(ANCHOR_MODELS)) {
    const rating = ratings.get(model);
    if (!rating) { continue; }
    const conserv = conservativeRating(rating);
    if (targetElo <= 200) { anchorLow = conserv; }
    if (targetElo >= 1500) { anchorHigh = conserv; }
  }

  // If we don't have both anchors, return raw conservative ratings
  if (anchorLow === null || anchorHigh === null || anchorHigh === anchorLow) {
    for (const [model, rating] of ratings) {
      normalized.set(model, Math.round(conservativeRating(rating)));
    }
    return normalized;
  }

  // Linear normalization
  const range = anchorHigh - anchorLow;
  for (const [model, rating] of ratings) {
    const raw = conservativeRating(rating);
    const elo = ((raw - anchorLow) / range) * (1500 - 200) + 200;
    normalized.set(model, Math.round(elo));
  }

  return normalized;
}

/** Fisher-Yates shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
