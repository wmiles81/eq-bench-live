import { generate, GenerateOptions } from './generator';
import { buildRubricJudgingPrompt } from '../data/judgingPrompts';
import { CRITERIA, Criterion } from '../data/criteria';

export interface JudgingResult {
  /** Raw scores per criterion name. */
  scores: Map<string, number>;
  /** The judge's full analysis text. */
  analysis: string;
  /** Criteria that were excluded (not relevant to the piece). */
  excluded: string[];
}

/**
 * Judge a model's creative writing output using the rubric prompt.
 * Returns parsed scores and the judge's analysis.
 */
export async function judgeWithRubric(
  writingPrompt: string,
  modelOutput: string,
  judgeOpts: Omit<GenerateOptions, 'prompt' | 'temperature'>
): Promise<JudgingResult> {
  const prompt = buildRubricJudgingPrompt(writingPrompt, modelOutput);

  const response = await generate({
    ...judgeOpts,
    prompt,
    temperature: 0.0, // Deterministic judging
  });

  return parseJudgeResponse(response);
}

/**
 * Parse scores from the judge's response text.
 * Looks for lines matching "Criterion Name: [Score]" in the [Scores] section.
 */
export function parseJudgeResponse(response: string): JudgingResult {
  const scores = new Map<string, number>();
  const excluded: string[] = [];

  // Extract analysis section
  const analysisMatch = response.match(/\[Analysis\]([\s\S]*?)\[Scores\]/i);
  const analysis = analysisMatch ? analysisMatch[1].trim() : response;

  // Extract scores section
  const scoresSection = response.split(/\[Scores\]/i)[1] || response;

  for (const criterion of CRITERIA) {
    const score = extractScore(scoresSection, criterion.name);
    if (score !== null) {
      scores.set(criterion.name, score);
    } else {
      excluded.push(criterion.name);
    }
  }

  return { scores, analysis, excluded };
}

/**
 * Extract a numeric score for a criterion from text.
 * Handles formats: "Criterion Name: [15]", "Criterion Name: 15", etc.
 */
function extractScore(text: string, criterionName: string): number | null {
  // Escape special regex chars in the criterion name
  const escaped = criterionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Try "Name: [N]" format first
  const bracketRegex = new RegExp(
    `${escaped}\\s*:\\s*\\[?(\\d+(?:\\.\\d+)?)\\]?`,
    'i'
  );
  const match = text.match(bracketRegex);

  if (match) {
    const val = parseFloat(match[1]);
    if (val >= 0 && val <= 20) {
      return val;
    }
  }

  return null;
}

/**
 * Invert scores for negative criteria.
 * For negative criteria, higher raw score = worse, so we invert: 20 - raw.
 */
export function invertNegativeScores(
  scores: Map<string, number>,
  criteria: Criterion[] = CRITERIA
): Map<string, number> {
  const adjusted = new Map<string, number>();

  for (const [name, score] of scores) {
    const criterion = criteria.find(c => c.name === name);
    if (criterion?.isNegative) {
      adjusted.set(name, 20 - score);
    } else {
      adjusted.set(name, score);
    }
  }

  return adjusted;
}
