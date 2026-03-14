import { generate, GenerateOptions } from '../benchmark/generator';
import { buildPairwisePrompt, PAIRWISE_CRITERIA, PairwiseCriterion } from '../data/judgingPrompts';

export interface ComparisonConfig {
  apiKey: string;
  apiUrl?: string;
  modelA: string;
  modelB: string;
  judgeModel: string;
  prompt: string;
  /** Max chars per model output to send to judge (bias control). */
  maxOutputChars?: number;
}

export interface CriterionResult {
  criterion: PairwiseCriterion;
  winner: 'A' | 'B';
  disparity: number; // 1-5 based on + count
}

export interface ComparisonResult {
  modelA: string;
  modelB: string;
  criteria: CriterionResult[];
  overallWinner: 'A' | 'B' | 'tie';
  winsA: number;
  winsB: number;
  reasoning: string;
  /** Forward pass result (A presented first). */
  forward: CriterionResult[];
  /** Reverse pass result (B presented first). */
  reverse: CriterionResult[];
  outputA: string;
  outputB: string;
}

/**
 * Run a pairwise comparison between two models on a given prompt.
 * Runs both forward and reverse orderings to mitigate position bias.
 */
export async function runComparison(config: ComparisonConfig): Promise<ComparisonResult> {
  const maxChars = config.maxOutputChars ?? 4000;

  // Generate from both models
  const [outputA, outputB] = await Promise.all([
    generate({
      apiKey: config.apiKey, apiUrl: config.apiUrl,
      model: config.modelA, prompt: config.prompt,
    }),
    generate({
      apiKey: config.apiKey, apiUrl: config.apiUrl,
      model: config.modelB, prompt: config.prompt,
    }),
  ]);

  const truncA = outputA.slice(0, maxChars);
  const truncB = outputB.slice(0, maxChars);

  const judgeBase: Omit<GenerateOptions, 'prompt'> = {
    apiKey: config.apiKey,
    apiUrl: config.apiUrl,
    model: config.judgeModel,
    temperature: 0.0,
  };

  // Forward: A first, B second
  const fwdPrompt = buildPairwisePrompt(config.prompt, truncA, truncB, 'A0493', 'A0488');
  const fwdResponse = await generate({ ...judgeBase, prompt: fwdPrompt });
  const forward = parsePairwiseResponse(fwdResponse, 'A0493', 'A0488');

  // Reverse: B first, A second
  const revPrompt = buildPairwisePrompt(config.prompt, truncB, truncA, 'B0493', 'B0488');
  const revResponse = await generate({ ...judgeBase, prompt: revPrompt });
  const reverseRaw = parsePairwiseResponse(revResponse, 'B0493', 'B0488');

  // Flip reverse results so winner always maps back to A/B
  const reverse: CriterionResult[] = reverseRaw.map(r => ({
    criterion: r.criterion,
    winner: r.winner === 'A' ? 'B' as const : 'A' as const,
    disparity: r.disparity,
  }));

  // Merge: average disparity, majority wins
  const merged = mergePasses(forward, reverse);

  const winsA = merged.filter(c => c.winner === 'A').length;
  const winsB = merged.filter(c => c.winner === 'B').length;

  return {
    modelA: config.modelA,
    modelB: config.modelB,
    criteria: merged,
    overallWinner: winsA > winsB ? 'A' : winsB > winsA ? 'B' : 'tie',
    winsA, winsB,
    reasoning: extractReasoning(fwdResponse),
    forward, reverse,
    outputA, outputB,
  };
}

/** Parse the JSON response from the pairwise judge. */
function parsePairwiseResponse(
  response: string,
  writerAId: string,
  writerBId: string
): CriterionResult[] {
  // Try to extract JSON from the response
  let json: Record<string, string>;
  try {
    const match = response.match(/\{[\s\S]*\}/);
    json = match ? JSON.parse(match[0]) : {};
  } catch {
    return [];
  }

  const results: CriterionResult[] = [];

  for (const criterion of PAIRWISE_CRITERIA) {
    const value = json[criterion];
    if (!value) { continue; }

    const isA = value.includes(writerAId);
    const isB = value.includes(writerBId);
    const plusCount = (value.match(/\+/g) || []).length;

    if (isA || isB) {
      results.push({
        criterion,
        winner: isA ? 'A' : 'B',
        disparity: Math.min(plusCount, 5),
      });
    }
  }

  return results;
}

/** Merge forward and reverse passes using majority rule. */
function mergePasses(
  forward: CriterionResult[],
  reverse: CriterionResult[]
): CriterionResult[] {
  const merged: CriterionResult[] = [];

  for (const fwd of forward) {
    const rev = reverse.find(r => r.criterion === fwd.criterion);
    if (!rev) {
      merged.push(fwd);
      continue;
    }

    if (fwd.winner === rev.winner) {
      // Agreement — average disparity
      merged.push({
        criterion: fwd.criterion,
        winner: fwd.winner,
        disparity: Math.round((fwd.disparity + rev.disparity) / 2),
      });
    } else {
      // Disagreement — pick the one with higher disparity, or forward as tiebreaker
      merged.push(fwd.disparity >= rev.disparity ? fwd : rev);
    }
  }

  return merged;
}

function extractReasoning(response: string): string {
  try {
    const match = response.match(/\{[\s\S]*\}/);
    if (match) {
      const json = JSON.parse(match[0]);
      return json.chain_of_thought_reasoning || '';
    }
  } catch {}
  return '';
}
