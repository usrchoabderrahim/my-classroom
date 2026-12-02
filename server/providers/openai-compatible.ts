import { ProviderError, type ChatChunk, type ChatRequest, type FailureKind } from './types.ts';

/* NVIDIA and OpenRouter both speak the OpenAI chat format, so one streaming client serves both. */

const FIRST_BYTE_MS = 30_000;   // the provider must answer within this time
const IDLE_MS = 45_000;         // and must not go silent mid-reply for longer than this

export function classify(status: number, message: string): FailureKind {
  const m = message.toLowerCase();
  if (status === 429) return 'rate_limit';
  if (status === 402) return 'no_credit';
  if (status === 401) return 'auth';
  if (status === 403) return /moderat|flagged/.test(m) ? 'bad_request' : 'auth';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504 || status === 524) return 'timeout';
  if (status >= 500) return 'overloaded';
  if (status === 400) {
    if (/model|endpoint|not (found|supported|available)|unavailable|deprecated/.test(m)) return 'not_found';
    if (/quota|limit|credit/.test(m)) return 'rate_limit';
    return 'bad_request';
  }
  return 'bad_request';
}

function errorText(body: string): string {
  try {
    const j = JSON.parse(body);
    const e = j.error ?? j;
    const raw = e?.metadata?.raw;
    return String(e?.message ?? e?.detail ?? j.detail ?? body) + (raw ? ' (' + String(raw).slice(0, 200) + ')' : '');
  } catch {
    return body.slice(0, 300);
  }
}

export interface CompatibleOptions {
  baseUrl: string;
  key: string;
  headers?: Record<string, string>;
}

export async function* streamChat(opts: CompatibleOptions, model: string, req: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatChunk> {
  const timer = new AbortController();
  const onAbort = () => timer.abort(signal.reason);
  signal.addEventListener('abort', onAbort, { once: true });
  let timedOut = false;
  let watchdog = setTimeout(() => { timedOut = true; timer.abort(); }, FIRST_BYTE_MS);
  const kick = () => { clearTimeout(watchdog); watchdog = setTimeout(() => { timedOut = true; timer.abort(); }, IDLE_MS); };

  try {
    let res: Response;
    try {
      res = await fetch(opts.baseUrl + '/chat/completions', {
        method: 'POST',
        signal: timer.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: 'Bearer ' + opts.key, ...opts.headers },
        body: JSON.stringify({
          model,
          messages: req.messages,
          stream: true,
          max_tokens: req.maxTokens ?? 900,
          temperature: req.temperature ?? 0.6,
          stream_options: { include_usage: true },
        }),
      });
    } catch (e) {
      if (signal.aborted) throw e;
      if (timedOut) throw new ProviderError('timeout', 'No answer within ' + FIRST_BYTE_MS / 1000 + ' s');
      throw new ProviderError('network', 'Could not reach the provider: ' + (e as Error).message);
    }

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '');
      const message = errorText(body) || res.statusText;
      const retry = Number(res.headers.get('retry-after'));
      throw new ProviderError(classify(res.status, message), message, res.status, Number.isFinite(retry) && retry > 0 ? retry : undefined);
    }

    kick();
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try { chunk = await reader.read(); }
      catch (e) {
        if (signal.aborted) throw e;
        if (timedOut) throw new ProviderError('timeout', 'The reply stopped for more than ' + IDLE_MS / 1000 + ' s');
        throw new ProviderError('network', 'The connection dropped: ' + (e as Error).message);
      }
      if (chunk.done) break;
      kick();
      buf += decoder.decode(chunk.value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;   // comments such as ": OPENROUTER PROCESSING"
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        let json: any;
        try { json = JSON.parse(data); } catch { continue; }
        // Some providers report a failure inside a 200 stream.
        if (json.error) {
          const message = errorText(JSON.stringify(json));
          const code = Number(json.error.code ?? json.error.status);
          throw new ProviderError(classify(Number.isFinite(code) ? code : 500, message), message, Number.isFinite(code) ? code : undefined);
        }
        const choice = json.choices?.[0];
        if (choice?.finish_reason === 'error') throw new ProviderError('overloaded', 'The model stopped with an error');
        // Reasoning text (delta.reasoning / reasoning_content) is ignored: the class hears only the answer.
        const text = choice?.delta?.content;
        if (typeof text === 'string' && text) yield { type: 'text', text };
        if (json.usage) yield { type: 'usage', prompt: Number(json.usage.prompt_tokens) || 0, completion: Number(json.usage.completion_tokens) || 0 };
      }
    }
  } finally {
    clearTimeout(watchdog);
    signal.removeEventListener('abort', onAbort);
  }
}

export async function getJSON(url: string, key: string | undefined, signal?: AbortSignal): Promise<any> {
  const res = await fetch(url, { signal, headers: key ? { Authorization: 'Bearer ' + key } : {} });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ProviderError(classify(res.status, body), errorText(body) || res.statusText, res.status);
  }
  return res.json();
}
