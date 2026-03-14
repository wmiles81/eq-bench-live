import * as https from 'https';
import * as http from 'http';

export interface GenerateOptions {
  apiKey: string;
  apiUrl?: string;
  model: string;
  prompt: string;
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
  minP?: number;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatCompletionResponse {
  choices: Array<{ message: { content: string } }>;
}

/**
 * Call an OpenAI-compatible chat completions API.
 * Returns the assistant's text content, with <think> blocks stripped.
 */
export async function generate(opts: GenerateOptions): Promise<string> {
  const {
    apiKey,
    apiUrl = 'https://openrouter.ai/api/v1/chat/completions',
    model,
    prompt,
    systemPrompt,
    temperature = 0.7,
    maxTokens = 8096,
    minP = 0.1,
  } = opts;

  const messages: ChatMessage[] = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  // Only set min_p for non-OpenAI endpoints (OpenAI rejects unknown params)
  if (minP !== undefined && !apiUrl.includes('api.openai.com')) {
    payload.min_p = minP;
  }

  const body = JSON.stringify(payload);
  const url = new URL(apiUrl);

  return new Promise<string>((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 240_000,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk: Buffer) => { data += chunk.toString(); });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`API error ${res.statusCode}: ${data.slice(0, 500)}`));
            return;
          }
          try {
            const parsed: ChatCompletionResponse = JSON.parse(data);
            let content = parsed.choices?.[0]?.message?.content || '';
            content = stripThinkingBlocks(content);
            resolve(content);
          } catch (err) {
            reject(new Error(`Failed to parse API response: ${err}`));
          }
        });
      }
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('API request timed out'));
    });
    req.write(body);
    req.end();
  });
}

/** Strip <think>, <thinking>, and <reasoning> blocks from model output. */
function stripThinkingBlocks(content: string): string {
  const patterns = [
    { open: '<think>', close: '</think>' },
    { open: '<thinking>', close: '</thinking>' },
    { open: '<reasoning>', close: '</reasoning>' },
  ];

  for (const { open, close } of patterns) {
    if (content.includes(open) && content.includes(close)) {
      const endIdx = content.indexOf(close) + close.length;
      content = content.slice(endIdx);
    }
  }

  return content.trim();
}
