import { keyFor } from '../config.ts';
import { getJSON, streamChat } from './openai-compatible.ts';
import type { ModelInfo, Provider } from './types.ts';

const BASE = 'https://integrate.api.nvidia.com/v1';

/* NVIDIA's catalog also lists embedders, guards, detectors and vision tools. Only chat models may teach. */
const NOT_CHAT = /embed|rerank|retriev|guard|safety|pii|gliner|detector|clip|calibration|translate|starcoder|parse|reward|cosmos|deplot|kosmos|fuyu|paligemma|neva|riva|asr|tts|audio|video|topic-control/i;

export const nvidia: Provider = {
  id: 'nvidia',
  name: 'NVIDIA',
  configured: () => !!keyFor('nvidia'),
  async listModels(signal) {
    const json = await getJSON(BASE + '/models', keyFor('nvidia'), signal);
    const list: ModelInfo[] = [];
    for (const m of json.data ?? []) {
      const id = String(m.id ?? '');
      if (!id || NOT_CHAT.test(id)) continue;
      list.push({ provider: 'nvidia', id, label: id.split('/').pop() ?? id });
    }
    return list;
  },
  chat(model, req, signal) {
    return streamChat({ baseUrl: BASE, key: keyFor('nvidia') ?? '' }, model, req, signal);
  },
};
