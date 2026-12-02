import type { Msg } from './lesson/prompts.ts';

/* The browser only talks to the local server. Keys and provider calls stay there. */

export interface RosterModel { provider: string; model: string; label: string; score: number; resting: number }
export interface Roster {
  mock: boolean;
  providers: Array<{ id: 'nvidia' | 'openrouter'; name: string; configured: boolean; source: 'app' | 'env' | null; masked: string | null }>;
  teacher: RosterModel[];
  seats: RosterModel[][];
  errors: Array<{ provider: string; message: string }>;
  updatedAt: number;
}

export async function getRoster(): Promise<Roster> {
  const res = await fetch('/api/roster');
  if (!res.ok) throw new Error('The local server did not answer. Start it with npm run dev.');
  return res.json();
}

export async function saveKey(provider: string, key: string | null): Promise<void> {
  const res = await fetch('/api/keys', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, key }) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'The key could not be saved.');
}

export async function refreshModels(): Promise<void> {
  await fetch('/api/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
}

export interface ChatCall {
  role: 'teacher' | 'student';
  seat?: number;
  purpose: string;
  messages: Msg[];
  json?: boolean;
  maxTokens?: number;
}

export interface ChatResult {
  text: string;
  model: string;
  label: string;
  provider: string;
  usage?: { prompt: number; completion: number };
  /** Models that failed before this one answered. */
  skipped: string[];
}

export class ChatError extends Error {
  constructor(message: string, public retryIn?: number) { super(message); this.name = 'ChatError'; }
}

export interface ChatHooks {
  signal?: AbortSignal;
  /** The whole reply so far, each time more arrives. */
  onText?: (text: string) => void;
  /** Which model is trying now. */
  onModel?: (label: string) => void;
  onSwitch?: (from: string, reason: string, to?: string) => void;
}

const REASONS: Record<string, string> = {
  rate_limit: 'hit its rate limit', no_credit: 'is out of free credit', auth: 'refused the key', not_found: 'is no longer offered',
  overloaded: 'is down', timeout: 'took too long', empty: 'sent nothing', invalid_json: 'answered in the wrong shape',
  bad_request: 'refused the request', network: 'could not be reached',
};
export const reasonText = (r: string) => REASONS[r] ?? r;

export async function chat(call: ChatCall, hooks: ChatHooks = {}): Promise<ChatResult> {
  let res: Response;
  try {
    res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(call), signal: hooks.signal });
  } catch (e) {
    if (hooks.signal?.aborted) throw e;
    throw new ChatError('The local server did not answer. Start it with npm run dev.');
  }
  if (!res.ok || !res.body) {
    throw new ChatError((await res.json().catch(() => null))?.error ?? 'The local server refused the request (' + res.status + ').');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', text = '', usage: ChatResult['usage'];
  const skipped: string[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let end: number;
    while ((end = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, end);
      buf = buf.slice(end + 2);
      const data = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
      if (!data) continue;
      const ev = JSON.parse(data);
      switch (ev.type) {
        case 'model': hooks.onModel?.(ev.label); break;
        case 'text': text += ev.text; hooks.onText?.(text); break;
        case 'reset': text = ''; hooks.onText?.(''); break;
        case 'switch': skipped.push(ev.from.label); hooks.onSwitch?.(ev.from.label, ev.reason, ev.to?.label); break;
        case 'usage': usage = { prompt: ev.prompt, completion: ev.completion }; break;
        case 'done': return { text: ev.text, model: ev.model, label: ev.label, provider: ev.provider, usage, skipped };
        case 'error': throw new ChatError(ev.message, ev.retryIn);
      }
    }
  }
  throw new ChatError('The reply stopped before it finished.');
}
