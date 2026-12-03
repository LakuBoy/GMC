// A model running on this computer through Ollama. For development: nothing leaves the machine.
import type { AiRequest } from './types';

export const ollamaModel = () => process.env.AI_MODEL || 'qwen3.5:9b';

export async function ollama({ system, input, schema }: AiRequest): Promise<unknown> {
  const url = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
  const res = await fetch(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ollamaModel(),
      stream: false,
      think: false,
      format: schema,
      keep_alive: '5m',
      options: { temperature: 0 },
      messages: [{ role: 'system', content: system }, { role: 'user', content: input }],
    }),
    // Loading a large model the first time can take more than a minute on a laptop.
    signal: AbortSignal.timeout(150_000),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  const body: { message?: { content?: string } } = await res.json();
  return JSON.parse(body.message?.content || '');
}
