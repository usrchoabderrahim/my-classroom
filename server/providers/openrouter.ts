import { keyFor } from '../config.ts';
import { getJSON, streamChat } from './openai-compatible.ts';
import type { ModelInfo, Provider } from './types.ts';

const BASE = 'https://openrouter.ai/api/v1';

/** OpenRouter's own router over its free models. Never ranked, only used as the very last try. */
export const OPENROUTER_FREE_ROUTER = 'openrouter/free';

const NOT_CHAT = /guard|safety|toolcall|lyria|embed|rerank/i;

export const openrouter: Provider = {
  id: 'openrouter',
  name: 'OpenRouter',
  configured: () => !!keyFor('openrouter'),
  async listModels(signal) {
    const json = await getJSON(BASE + '/models', undefined, signal);
    const list: ModelInfo[] = [];
    for (const m of json.data ?? []) {
      const id = String(m.id ?? '');
      const free = m.pricing && String(m.pricing.prompt) === '0' && String(m.pricing.completion) === '0';
      const out: string[] = m.architecture?.output_modalities ?? ['text'];
      if (!free || !id || NOT_CHAT.test(id) || out.some(x => x !== 'text')) continue;
      if (id !== OPENROUTER_FREE_ROUTER && Number(m.context_length) < 8000) continue;
      list.push({ provider: 'openrouter', id, label: id.split('/').pop()!.replace(/:free$/, ''), context: Number(m.context_length) || undefined });
    }
    return list;
  },
  chat(model, req, signal) {
    return streamChat({
      baseUrl: BASE,
      key: keyFor('openrouter') ?? '',
      headers: { 'HTTP-Referer': 'https://github.com/usrchoabderrahim/my-classroom', 'X-Title': 'My Classroom' },
    }, model, req, signal);
  },
};
