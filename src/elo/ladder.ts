import * as vscode from 'vscode';
import * as path from 'path';
import {
  Rating, createRating, processMatches, rankModels, MatchResult,
} from './trueSkill';

const LADDER_FILE = '.eq-bench/ladder.json';

export interface LadderData {
  ratings: Record<string, { mu: number; sigma: number }>;
  matches: Array<{
    winner: string;
    loser: string;
    disparity: number;
    promptId?: string;
    timestamp: string;
  }>;
}

/**
 * Get the ladder file URI.
 */
function getLadderUri(): vscode.Uri | undefined {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) { return undefined; }
  return vscode.Uri.joinPath(folders[0].uri, LADDER_FILE);
}

/**
 * Load the ladder from workspace.
 */
export async function loadLadder(): Promise<LadderData> {
  const uri = getLadderUri();
  if (!uri) { return { ratings: {}, matches: [] }; }

  try {
    const data = await vscode.workspace.fs.readFile(uri);
    return JSON.parse(Buffer.from(data).toString('utf-8'));
  } catch {
    return { ratings: {}, matches: [] };
  }
}

/**
 * Save the ladder to workspace.
 */
export async function saveLadder(ladder: LadderData): Promise<void> {
  const uri = getLadderUri();
  if (!uri) { return; }

  // Ensure parent directory exists
  const parentUri = vscode.Uri.joinPath(uri, '..');
  try { await vscode.workspace.fs.createDirectory(parentUri); } catch { /* exists */ }

  const data = Buffer.from(JSON.stringify(ladder, null, 2), 'utf-8');
  await vscode.workspace.fs.writeFile(uri, data);
}

/**
 * Record a match result and update the ladder.
 */
export async function recordMatch(
  winnerId: string,
  loserId: string,
  disparity: number = 3,
  promptId?: string
): Promise<LadderData> {
  const ladder = await loadLadder();

  // Record the match
  ladder.matches.push({
    winner: winnerId, loser: loserId, disparity,
    promptId, timestamp: new Date().toISOString(),
  });

  // Rebuild ratings from scratch (ensures consistency)
  const ratingMap = new Map<string, Rating>();
  // Initialize all known models
  for (const m of ladder.matches) {
    if (!ratingMap.has(m.winner)) { ratingMap.set(m.winner, createRating()); }
    if (!ratingMap.has(m.loser)) { ratingMap.set(m.loser, createRating()); }
  }

  const matchResults: MatchResult[] = ladder.matches.map(m => ({
    winnerModelId: m.winner,
    loserModelId: m.loser,
    disparity: m.disparity,
  }));

  const updatedRatings = processMatches(
    new Map(Object.entries(ladder.ratings).map(([id, r]) => [id, r as Rating])),
    matchResults
  );

  // Each time we rebuild from scratch, start fresh
  const freshRatings = new Map<string, Rating>();
  for (const m of ladder.matches) {
    if (!freshRatings.has(m.winner)) { freshRatings.set(m.winner, createRating()); }
    if (!freshRatings.has(m.loser)) { freshRatings.set(m.loser, createRating()); }
  }

  const finalRatings = processMatches(freshRatings, matchResults);

  // Serialize
  ladder.ratings = {};
  for (const [id, r] of finalRatings) {
    ladder.ratings[id] = { mu: r.mu, sigma: r.sigma };
  }

  await saveLadder(ladder);
  return ladder;
}

/**
 * Get ranked ladder entries.
 */
export function getRankedLadder(
  ladder: LadderData
): Array<{ rank: number; modelId: string; mu: number; sigma: number; score: number; matches: number }> {
  const ratingMap = new Map<string, Rating>();
  for (const [id, r] of Object.entries(ladder.ratings)) {
    ratingMap.set(id, r as Rating);
  }

  const ranked = rankModels(ratingMap);

  // Count matches per model
  const matchCounts = new Map<string, number>();
  for (const m of ladder.matches) {
    matchCounts.set(m.winner, (matchCounts.get(m.winner) || 0) + 1);
    matchCounts.set(m.loser, (matchCounts.get(m.loser) || 0) + 1);
  }

  return ranked.map((entry, i) => ({
    rank: i + 1,
    modelId: entry.modelId,
    mu: round(entry.rating.mu, 2),
    sigma: round(entry.rating.sigma, 2),
    score: entry.conservativeScore,
    matches: matchCounts.get(entry.modelId) || 0,
  }));
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
