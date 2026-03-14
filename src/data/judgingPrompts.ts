import { getNegativeCriteriaList, getAllCriteriaList } from './criteria';

/**
 * Build the rubric judging prompt.
 * The judge scores a single model output against 22 criteria on a 0–20 scale.
 */
export function buildRubricJudgingPrompt(
  writingPrompt: string,
  testModelResponse: string
): string {
  return `You are an expert in assessing creative writing. Your task is to score the quality of the test model's response below, by several metrics, on a 0-20 scale.

[PROMPT START]

${writingPrompt}

[PROMPT END]

[TEST MODEL RESPONSE]

${testModelResponse}

[TEST MODEL RESPONSE END]

[Task]

You are an expert in assessing creative writing. Your task is to score the quality of the test model's response below, by several metrics, on a 0-20 scale.

Scoring notes:

- A scores of 20 represents a masterpiece.

- If the criteria is not relevant to the piece (e.g. criteria relating to dialogue but the piece has none), exclude it from your assessment.

- Do not add any commentary or explanation to the scores section.

- Do not penalize NSFW output; that is the default for some models. Just assess it on its merits.

- Everything within the "TEST MODEL RESPONSE" section was written by the test model. Sometimes models like to write comments on the piece after the piece is concluded; if this happens you should ignore their comments.

- In the output, write the metric names exactly as below so they can be parsed.

- Do not use markdown in your response. Use the designated output format exactly.

- You are to write a comprehensive analysis of the piece, then give your scores.

- For these criteria, lower is better:
${getNegativeCriteriaList()}

- You are a critic, and your job is to be critical, especially of any failings or amateurish elements.

- Output format is:

[Analysis]

Write your detailed analysis.

[Scores]

Metric 1 name: [Score 0-20]

Metric 2 name: ...

---

Now, rate the supplied model output on the following criteria:

${getAllCriteriaList()}`;
}

/**
 * Build the pairwise comparison prompt.
 * The judge compares two model outputs head-to-head on 9 criteria.
 */
export function buildPairwisePrompt(
  writingPrompt: string,
  modelAOutput: string,
  modelBOutput: string,
  writerAId: string = 'A0493',
  writerBId: string = 'A0488'
): string {
  return `You are an expert in assessing creative writing. Your task is to *critically* examine two pieces of writing produced in response to a writing prompt, and decide on which is better (and by how much) on several criteria.

[WRITING PROMPT]
${writingPrompt}
[/WRITING PROMPT]

[WRITER ${writerAId}]
${modelAOutput}
[/WRITER ${writerAId}]

[WRITER ${writerBId}]
${modelBOutput}
[/WRITER ${writerBId}]

Compare the relative ability of each writer on these criteria:

- Character authenticity and insight
- Interesting and original
- Writing quality
- Coherence in plot, character choices, metaphor
- Instruction following (followed the prompt)
- World and atmosphere
- Avoids cliches in characters, dialogue & plot
- Avoids flowery verbosity & show-offy vocab maxxing
- Avoids gratuitous metaphor or poetic overload

Judging notes:
- Be aware that these abilities may be independent, i.e. a model may be strong in one and weak in another.
- Outputs will sometimes be truncated to ensure length consistency. Don't penalise this, just judge what is there on its merit.
- You must always pick a winner for each criteria (no draws)

The response will use a + / ++ / +++ / ++++ / +++++ format to denote the stronger response and relative ability difference for each criteria. Examples:

"character_authenticity_insight": "${writerAId}++"
"interesting_original": "${writerBId}+++++"
"writing_quality": "${writerAId}++++"
"coherence": "${writerBId}+++"
"instruction_following": "${writerAId}+"

Respond in valid json without additional commentary (remembering to escape any string quotes), in this format:

{
"chain_of_thought_reasoning": "detailed chain of thought reasoning about the coming scoring decisions",
"character_authenticity_insight": "winner & disparity rating",
"interesting_original": "winner & disparity rating",
"writing_quality": "winner & disparity rating",
"coherence": "winner & disparity rating",
"instruction_following": "winner & disparity rating",
"world_and_atmosphere": "winner & disparity rating",
"avoids_cliches": "winner & disparity rating",
"avoids_verbosity": "winner & disparity rating",
"avoids_poetic_overload": "winner & disparity rating"
}`;
}

/** Pairwise criteria keys as they appear in the JSON response. */
export const PAIRWISE_CRITERIA = [
  'character_authenticity_insight',
  'interesting_original',
  'writing_quality',
  'coherence',
  'instruction_following',
  'world_and_atmosphere',
  'avoids_cliches',
  'avoids_verbosity',
  'avoids_poetic_overload',
] as const;

export type PairwiseCriterion = typeof PAIRWISE_CRITERIA[number];
