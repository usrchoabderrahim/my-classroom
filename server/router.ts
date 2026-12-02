import { ProviderError, type ChatRequest, type FailureKind, type Provider, type ProviderId } from './providers/types.ts';
import type { Ranked } from './ranking.ts';
import { stripThink, ThinkFilter } from './think.ts';

/* The fallback system. A call walks down its list of models. When a model is rate limited,
   out of free credit, gone, down, too slow, silent, or answers a JSON task with something else,
   the call moves to the next model, and the failed model rests for a while so the next calls
   skip it. If a model fails after it already started talking, the partial reply is thrown away
   and the next model starts over. */

export type ModelRef = { provider: ProviderId; model: string; label: string };

export type RouterEvent =
  | ({ type: 'model' } & ModelRef)
  | { type: 'text'; text: string }
  | { type: 'reset' }
  | { type: 'switch'; from: ModelRef; to?: ModelRef; reason: FailureKind; message: string }
  | { type: 'usage'; prompt: number; completion: number }
  | ({ type: 'done'; text: string } & ModelRef);

export interface Attempt { label: string; reason: FailureKind; message: string }

export class AllModelsFailed extends Error {
  constructor(public attempts: Attempt[], public retryInSeconds?: number) {
    super(attempts.length
      ? 'Every model failed. ' + attempts.map(a => a.label + ': ' + a.reason).join('; ')
      : 'Every model is resting after recent failures' + (retryInSeconds ? '. Try again in about ' + retryInSeconds + ' s' : '') + '.');
    this.name = 'AllModelsFailed';
  }
}

/** How long a failed model rests, in seconds, and whether its whole provider rests with it. */
export function restFor(e: ProviderError): { seconds: number; wholeProvider: boolean } {
  const m = e.message.toLowerCase();
  switch (e.kind) {
    case 'rate_limit':
      if (/per[- ]?day|daily|free-models-per/.test(m)) return { seconds: 3600, wholeProvider: true };
      return { seconds: Math.min(e.retryAfter ?? 60, 600), wholeProvider: false };
    case 'no_credit': return { seconds: 900, wholeProvider: true };
    case 'auth': return { seconds: 600, wholeProvider: true };
    case 'not_found': return { seconds: 1800, wholeProvider: false };
    case 'overloaded':
    case 'timeout':
    case 'network': return { seconds: 45, wholeProvider: false };
    default: return { seconds: 0, wholeProvider: false };   // empty, invalid_json, bad_request: just try the next one
  }
}

/** Finds the JSON object in a reply that may be wrapped in ``` fences or a sentence. */
export function extractJSON(text: string): string | null {
  const s = stripThink(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const tries = [s];
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) tries.push(s.slice(a, b + 1));
  for (const t of tries) {
    try {
      const v = JSON.parse(t);
      if (v && typeof v === 'object' && !Array.isArray(v)) return JSON.stringify(v);
    } catch { /* next */ }
  }
  return null;
}

export interface RunOptions {
  signal: AbortSignal;
  /** The reply must be a JSON object. It is checked before it is accepted, and not streamed. */
  json?: boolean;
  maxAttempts?: number;
}

export class Router {
  private resting = new Map<string, { until: number; kind: FailureKind }>();

  constructor(private provider: (id: ProviderId) => Provider, private now: () => number = Date.now) {}

  private key(p: ProviderId, model: string) { return p + '|' + model; }

  /** Seconds left before this model may be tried again, or 0. */
  restingFor(p: ProviderId, model: string): number {
    const t = this.now();
    const a = this.resting.get(this.key(p, model));
    const b = this.resting.get(this.key(p, '*'));
    const until = Math.max(a && a.until > t ? a.until : 0, b && b.until > t ? b.until : 0);
    return until ? Math.ceil((until - t) / 1000) : 0;
  }

  /** Bad answers in a row per model: an empty reply or broken JSON once is luck, twice is a habit. */
  private strikes = new Map<string, number>();

  rest(p: ProviderId, model: string, e: ProviderError) {
    const key = this.key(p, model);
    if (e.kind === 'empty' || e.kind === 'invalid_json') {
      const n = (this.strikes.get(key) ?? 0) + 1;
      this.strikes.set(key, n);
      if (n < 2) return;
      // A model that keeps wasting calls (hidden reasoning eats its tokens, or it ignores the JSON format) rests 10 minutes.
      this.strikes.delete(key);
      this.resting.set(key, { until: this.now() + 600_000, kind: e.kind });
      return;
    }
    const r = restFor(e);
    if (!r.seconds) return;
    this.resting.set(this.key(p, r.wholeProvider ? '*' : model), { until: this.now() + r.seconds * 1000, kind: e.kind });
  }

  /** Forget every rest, e.g. after a new key is saved. */
  clear() { this.resting.clear(); this.strikes.clear(); }

  async *run(chain: Ranked[], req: ChatRequest, opts: RunOptions): AsyncGenerator<RouterEvent> {
    const maxAttempts = opts.maxAttempts ?? 6;
    const attempts: Attempt[] = [];
    const ready = chain.filter(m => !this.restingFor(m.provider, m.id));
    if (!ready.length) {
      const soonest = Math.min(...chain.map(m => this.restingFor(m.provider, m.id)).filter(Boolean));
      throw new AllModelsFailed([], Number.isFinite(soonest) ? soonest : undefined);
    }

    for (let i = 0; i < ready.length && attempts.length < maxAttempts; i++) {
      const m = ready[i];
      // An earlier failure in this same call may have rested the whole provider.
      if (this.restingFor(m.provider, m.id)) continue;
      const ref: ModelRef = { provider: m.provider, model: m.id, label: m.label };
      yield { type: 'model', ...ref };

      const filter = new ThinkFilter();
      let text = '';
      let shown = false;
      try {
        for await (const chunk of this.provider(m.provider).chat(m.id, req, opts.signal)) {
          if (chunk.type === 'usage') { yield chunk; continue; }
          const clean = filter.push(chunk.text);
          if (!clean) continue;
          text += clean;
          if (!opts.json) {
            // Leading blank lines are held until real words arrive.
            if (!shown && !text.trim()) continue;
            yield { type: 'text', text: shown ? clean : text };
            shown = true;
          }
        }
        text += filter.flush();
        if (!text.trim()) throw new ProviderError('empty', 'The model sent an empty reply');
        let final = text.trim();
        if (opts.json) {
          const json = extractJSON(final);
          if (!json) throw new ProviderError('invalid_json', 'The reply was not the JSON the class needs');
          final = json;
        }
        this.strikes.delete(this.key(m.provider, m.id));
        yield { type: 'done', ...ref, text: final };
        return;
      } catch (e) {
        if (opts.signal.aborted) throw e;
        const err = e instanceof ProviderError ? e : new ProviderError('network', (e as Error)?.message || String(e));
        this.rest(m.provider, m.id, err);
        attempts.push({ label: m.label, reason: err.kind, message: err.message.slice(0, 200) });
        if (shown) yield { type: 'reset' };
        const next = ready.slice(i + 1).find(x => !this.restingFor(x.provider, x.id));
        yield {
          type: 'switch', from: ref, reason: err.kind, message: err.message.slice(0, 200),
          to: next && attempts.length < maxAttempts ? { provider: next.provider, model: next.id, label: next.label } : undefined,
        };
      }
    }
    throw new AllModelsFailed(attempts);
  }
}
