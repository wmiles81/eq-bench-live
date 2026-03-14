/**
 * Pure TypeScript TrueSkill implementation for ranking models.
 * Simplified two-player version (no teams, no draws).
 *
 * References:
 * - Herbrich, Minka, Graepel (2007) "TrueSkill: A Bayesian Skill Rating System"
 */

/** Default parameters matching Microsoft TrueSkill. */
const MU_DEFAULT = 25.0;        // Initial mean
const SIGMA_DEFAULT = 25.0 / 3; // Initial standard deviation
const BETA = 25.0 / 6;          // Performance variance (half sigma)
const TAU = 25.0 / 300;         // Dynamics factor (additive sigma per game)

export interface Rating {
  mu: number;      // Mean skill
  sigma: number;   // Standard deviation (uncertainty)
}

export interface MatchResult {
  winnerModelId: string;
  loserModelId: string;
  disparity?: number; // 1–5 scale from pairwise comparison
}

/**
 * Create a default rating for a new model.
 */
export function createRating(mu = MU_DEFAULT, sigma = SIGMA_DEFAULT): Rating {
  return { mu, sigma };
}

/**
 * Conservative skill estimate (used for ranking).
 * mu - 3*sigma = ~99% confidence lower bound.
 */
export function conservativeRating(r: Rating): number {
  return r.mu - 3 * r.sigma;
}

/**
 * Update ratings after a match.
 * Returns [updatedWinner, updatedLoser].
 */
export function updateRatings(
  winner: Rating,
  loser: Rating,
  disparity: number = 3
): [Rating, Rating] {
  // Add dynamics factor (accounts for skill change over time)
  const w = { mu: winner.mu, sigma: Math.sqrt(winner.sigma ** 2 + TAU ** 2) };
  const l = { mu: loser.mu, sigma: Math.sqrt(loser.sigma ** 2 + TAU ** 2) };

  const c = Math.sqrt(2 * BETA ** 2 + w.sigma ** 2 + l.sigma ** 2);
  const t = (w.mu - l.mu) / c;

  // Scale the update by disparity (1–5)
  const disparityScale = 0.5 + (disparity / 5) * 0.5; // Range: 0.7–1.0

  const v = vFunction(t);
  const wF = wFunction(t);

  const wMuDelta = (w.sigma ** 2 / c) * v * disparityScale;
  const lMuDelta = (l.sigma ** 2 / c) * v * disparityScale;

  const wSigmaFactor = 1 - (w.sigma ** 2 / c ** 2) * wF;
  const lSigmaFactor = 1 - (l.sigma ** 2 / c ** 2) * wF;

  return [
    {
      mu: w.mu + wMuDelta,
      sigma: w.sigma * Math.sqrt(Math.max(wSigmaFactor, 0.001)),
    },
    {
      mu: l.mu - lMuDelta,
      sigma: l.sigma * Math.sqrt(Math.max(lSigmaFactor, 0.001)),
    },
  ];
}

/**
 * Process a batch of match results and return updated ratings.
 */
export function processMatches(
  initialRatings: Map<string, Rating>,
  matches: MatchResult[]
): Map<string, Rating> {
  const ratings = new Map(initialRatings);

  for (const match of matches) {
    let winner = ratings.get(match.winnerModelId) || createRating();
    let loser = ratings.get(match.loserModelId) || createRating();

    const [updatedWinner, updatedLoser] = updateRatings(
      winner, loser, match.disparity ?? 3
    );

    ratings.set(match.winnerModelId, updatedWinner);
    ratings.set(match.loserModelId, updatedLoser);
  }

  return ratings;
}

/**
 * Rank models by conservative rating (descending).
 */
export function rankModels(
  ratings: Map<string, Rating>
): Array<{ modelId: string; rating: Rating; conservativeScore: number }> {
  const entries = Array.from(ratings.entries()).map(([id, r]) => ({
    modelId: id,
    rating: r,
    conservativeScore: round(conservativeRating(r), 2),
  }));

  entries.sort((a, b) => b.conservativeScore - a.conservativeScore);
  return entries;
}

// ── Gaussian helpers ──

/** PDF of standard normal. */
function phi(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/** CDF of standard normal (approximation). */
function Phi(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  const t = 1.0 / (1.0 + p * Math.abs(x));
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x / 2);

  return 0.5 * (1.0 + sign * y);
}

/** V function: pdf(t) / cdf(t). */
function vFunction(t: number): number {
  const denom = Phi(t);
  if (denom < 1e-10) { return -t; } // Prevent division by zero
  return phi(t) / denom;
}

/** W function: v(t) * (v(t) + t). */
function wFunction(t: number): number {
  const v = vFunction(t);
  return v * (v + t);
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
