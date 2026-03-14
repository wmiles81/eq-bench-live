/** The 22 rubric criteria used for judging creative writing. */
export interface Criterion {
  name: string;
  /** If true, lower scores are better and the score should be inverted (20 - raw). */
  isNegative: boolean;
}

export const CRITERIA: Criterion[] = [
  // Positive criteria (higher = better)
  { name: 'Adherence to Instructions', isNegative: false },
  { name: 'Believable Character Actions', isNegative: false },
  { name: 'Nuanced Characters', isNegative: false },
  { name: 'Consistent Voice/Tone of Writing', isNegative: false },
  { name: 'Imagery and Descriptive Quality', isNegative: false },
  { name: 'Elegant Prose', isNegative: false },
  { name: 'Emotionally Engaging', isNegative: false },
  { name: 'Emotionally Complex', isNegative: false },
  { name: 'Coherent', isNegative: false },
  { name: 'Well-earned Lightness or Darkness', isNegative: false },
  { name: 'Sentences Flow Naturally', isNegative: false },
  { name: 'Overall Reader Engagement', isNegative: false },
  { name: 'Overall Impression', isNegative: false },

  // Negative criteria (lower = better, inverted during scoring)
  { name: 'Meandering', isNegative: true },
  { name: 'Weak Dialogue', isNegative: true },
  { name: 'Tell-Don\'t-Show', isNegative: true },
  { name: 'Unsurprising or Uncreative', isNegative: true },
  { name: 'Amateurish', isNegative: true },
  { name: 'Purple Prose', isNegative: true },
  { name: 'Overwrought', isNegative: true },
  { name: 'Incongruent Ending Positivity', isNegative: true },
  { name: 'Unearned Transformations', isNegative: true },
];

export const POSITIVE_CRITERIA = CRITERIA.filter(c => !c.isNegative);
export const NEGATIVE_CRITERIA = CRITERIA.filter(c => c.isNegative);

/** Format negative criteria names for the judging prompt. */
export function getNegativeCriteriaList(): string {
  return NEGATIVE_CRITERIA.map(c => `  - ${c.name}`).join('\n');
}

/** Format all criteria names for the judging prompt. */
export function getAllCriteriaList(): string {
  return CRITERIA.map(c => `- ${c.name}`).join('\n');
}
