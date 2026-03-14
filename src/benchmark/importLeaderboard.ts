/**
 * Import historical benchmark data from upstream EQ-Bench Creative Writing Benchmark.
 * Seeds the ELO ladder with reference model ratings for leaderboard comparability.
 */

import * as vscode from 'vscode';
import { HISTORICAL_SCORES, HistoricalScore } from '../data/historicalScores';
import { loadLadder, saveLadder } from '../elo/ladder';
import { createRating, Rating } from '../elo/trueSkill';

/**
 * Register the import command.
 */
export function registerImportCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('eq-bench-live.importLeaderboard', async () => {
      const confirm = await vscode.window.showWarningMessage(
        `Import ${HISTORICAL_SCORES.length} models from EQ-Bench leaderboard? ` +
        `This will seed your ELO ladder with reference ratings.`,
        { modal: true },
        'Import'
      );
      if (confirm !== 'Import') { return; }

      await importHistoricalData();
    })
  );
}

/**
 * Import historical scores into the ladder as reference ratings.
 * Maps rubric scores to TrueSkill mu values using a linear scale.
 */
async function importHistoricalData(): Promise<void> {
  const ladder = await loadLadder();

  // Track how many new vs updated
  let added = 0;
  let skipped = 0;

  for (const entry of HISTORICAL_SCORES) {
    // Don't overwrite models that already have real match data
    if (ladder.ratings[entry.model]) {
      skipped++;
      continue;
    }

    // Map rubric score (0-100) to TrueSkill mu
    // Scale: score 30 → mu 15, score 85 → mu 38
    // This matches the linear mapping used in eloRunner.ts
    const mu = 15 + (entry.eqbenchCreativeScore / 100) * 23;

    // Higher sigma for imported data (more uncertainty than real matches)
    // Real matches start at sigma = 25/3 ≈ 8.33
    // Imported data gets sigma = 10 (wider uncertainty)
    const sigma = 10;

    ladder.ratings[entry.model] = { mu, sigma };
    added++;
  }

  await saveLadder(ladder);

  vscode.window.showInformationMessage(
    `Imported ${added} reference models (${skipped} already in ladder). ` +
    `Your ELO comparisons can now rank against the leaderboard.`
  );
}
