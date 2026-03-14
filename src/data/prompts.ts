/** Shape of a prompt entry from prompts.json. */
export interface WritingPrompt {
  category: string;
  title: string;
  writing_prompt: string;
  seed_modifiers: string[];
}

/** The full prompts map keyed by prompt ID. */
export type PromptsMap = Record<string, WritingPrompt>;

/** Load prompts from the bundled JSON. */
export function loadPrompts(): PromptsMap {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('./prompts.json') as PromptsMap;
}

/**
 * Build the full writing prompt with a specific seed modifier injected.
 * The <SEED> placeholder in the prompt is replaced with the modifier text.
 */
export function buildPromptWithSeed(prompt: WritingPrompt, seedIndex: number): string {
  const seed = prompt.seed_modifiers[seedIndex % prompt.seed_modifiers.length];
  return prompt.writing_prompt.replace('<SEED>', seed);
}
