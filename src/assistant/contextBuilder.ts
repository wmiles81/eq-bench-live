import { StoredRun } from '../benchmark/storage';

/**
 * Build a focused context string for the AI assistant.
 * Keeps token count low by summarizing rather than including raw data.
 */
export function buildAssistantContext(
  run?: StoredRun,
  userQuestion?: string
): string {
  const parts: string[] = [];

  parts.push('You are an expert creative writing analyst built into the Eq Bench Live VS Code extension.');
  parts.push('You help users understand benchmark results, interpret scores, and improve their writing.');
  parts.push('Be concise, specific, and actionable. Use the data provided to give grounded answers.');

  if (run?.scores) {
    parts.push('\n--- BENCHMARK RUN DATA ---');
    parts.push(`Model: ${run.model}`);
    parts.push(`Judge: ${run.judgeModel}`);
    parts.push(`Overall Score: ${run.scores.eqbenchCreativeScore.toFixed(1)}/100`);

    if (run.scores.ci95) {
      parts.push(`95% CI: ${run.scores.ci95.low.toFixed(1)}–${run.scores.ci95.high.toFixed(1)}`);
    }

    parts.push(`Tasks completed: ${run.tasks.length}`);

    // Per-criterion summary (sorted by score)
    const criteria = Object.entries(run.scores.perCriterion)
      .sort(([, a], [, b]) => b - a);

    parts.push('\nPer-criterion scores (0–20, adjusted):');
    for (const [name, score] of criteria) {
      const bar = score >= 15 ? '█' : score >= 10 ? '▓' : score >= 5 ? '▒' : '░';
      parts.push(`  ${bar} ${name}: ${score.toFixed(1)}`);
    }

    // Find best and worst tasks
    if (run.tasks.length > 0) {
      const sorted = [...run.tasks].sort((a, b) => b.averageScore - a.averageScore);
      const best = sorted[0];
      const worst = sorted[sorted.length - 1];

      parts.push(`\nBest task: Prompt #${best.promptId} (${best.averageScore.toFixed(1)}/20)`);
      parts.push(`Worst task: Prompt #${worst.promptId} (${worst.averageScore.toFixed(1)}/20)`);

      // Include the worst task's analysis for context
      if (worst.analysis) {
        parts.push(`\nWorst task analysis excerpt:\n${worst.analysis.slice(0, 500)}`);
      }
    }

    parts.push('--- END DATA ---');
  }

  return parts.join('\n');
}

/**
 * Build a system prompt for the AI assistant chat.
 */
export function buildSystemPrompt(run?: StoredRun): string {
  return buildAssistantContext(run);
}

/**
 * Estimate token count (rough: ~4 chars per token).
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
