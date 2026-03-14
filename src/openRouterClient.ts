import * as https from 'https';

/** Shape of a single model from OpenRouter's /api/v1/models endpoint. */
export interface OpenRouterModel {
  id: string;
  name: string;
  description?: string;
  context_length: number;
  pricing: {
    prompt: string;   // cost per token as string, e.g. "0.000001"
    completion: string;
  };
  supported_parameters?: string[];
  top_provider?: {
    max_completion_tokens?: number;
  };
}

interface OpenRouterModelsResponse {
  data: OpenRouterModel[];
}

/**
 * Fetch the full list of available models from OpenRouter.
 * The /api/v1/models endpoint does not require auth.
 */
export function fetchModels(): Promise<OpenRouterModel[]> {
  return new Promise((resolve, reject) => {
    const url = 'https://openrouter.ai/api/v1/models';

    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk: Buffer) => { data += chunk.toString(); });
      res.on('end', () => {
        try {
          const parsed: OpenRouterModelsResponse = JSON.parse(data);
          if (!parsed.data || !Array.isArray(parsed.data)) {
            reject(new Error('Unexpected response format from OpenRouter'));
            return;
          }
          // Sort alphabetically by name
          const sorted = parsed.data.sort((a, b) =>
            (a.name || a.id).localeCompare(b.name || b.id)
          );
          resolve(sorted);
        } catch (err) {
          reject(new Error(`Failed to parse OpenRouter response: ${err}`));
        }
      });
      res.on('error', (err) => reject(err));
    }).on('error', (err) => reject(err));
  });
}

/** Format per-token price to per-million-token price string. */
export function formatPrice(perTokenPrice: string): string {
  const val = parseFloat(perTokenPrice);
  if (isNaN(val) || val === 0) { return 'Free'; }
  const perMillion = val * 1_000_000;
  if (perMillion < 0.01) { return '<$0.01'; }
  return `$${perMillion.toFixed(2)}`;
}

/** Check if a model supports tool/function calling. */
export function supportsTools(model: OpenRouterModel): boolean {
  return Array.isArray(model.supported_parameters) &&
    model.supported_parameters.includes('tools');
}
