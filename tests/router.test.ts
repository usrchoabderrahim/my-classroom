import { describe, expect, it } from 'vitest';
import { AllModelsFailed, extractJSON, Router, type RouterEvent } from '../server/router.ts';
import { ProviderError, type ChatChunk, type Provider } from '../server/providers/types.ts';
import type { Ranked } from '../server/ranking.ts';
import { ThinkFilter } from '../server/think.ts';

type Script = Record<string, () => AsyncGenerator<ChatChunk>>;

function fakeProvider(script: Script, calls: string[]): Provider {
  return {
    id: 'mock', name: 'fake', configured: () => true,
    async listModels() { return []; },
    chat(model) { calls.push(model); return script[model](); },
  };
}

const r = (id: string): Ranked => ({ provider: 'mock', id, label: id, score: 50, reasoning: false });
async function* says(...pieces: string[]): AsyncGenerator<ChatChunk> { for (const text of pieces) yield { type: 'text', text }; }
async function* fails(e: ProviderError, ...before: string[]): AsyncGenerator<ChatChunk> {
  for (const text of before) yield { type: 'text', text };
  throw e;
}

async function collect(gen: AsyncGenerator<RouterEvent>) {
  const out: RouterEvent[] = [];
  for await (const ev of gen) out.push(ev);
  return out;
}

const signal = () => new AbortController().signal;
const req = { messages: [{ role: 'user' as const, content: 'hi' }] };

describe('Router fallback', () => {
  it('moves to the next model on a rate limit and rests the failed one', async () => {
    const calls: string[] = [];
    let now = 1_000_000;
    const router = new Router(() => fakeProvider({
      a: () => fails(new ProviderError('rate_limit', 'slow down', 429, 30)),
      b: () => says('Hello ', 'class'),
    }, calls), () => now);
    const events = await collect(router.run([r('a'), r('b')], req, { signal: signal() }));
    const done = events.find(e => e.type === 'done');
    expect(done && done.type === 'done' && done.model).toBe('b');
    expect(done && done.type === 'done' && done.text).toBe('Hello class');
    expect(events.some(e => e.type === 'switch' && e.reason === 'rate_limit')).toBe(true);
    expect(router.restingFor('mock', 'a')).toBe(30);

    // The next call skips the resting model without asking it.
    calls.length = 0;
    await collect(router.run([r('a'), r('b')], req, { signal: signal() }));
    expect(calls).toEqual(['b']);

    // After the rest, it is tried again.
    now += 31_000;
    expect(router.restingFor('mock', 'a')).toBe(0);
  });

  it('throws away a half reply when a model fails mid-stream', async () => {
    const router = new Router(() => fakeProvider({
      a: () => fails(new ProviderError('overloaded', 'gone', 503), 'Half an ans'),
      b: () => says('Full answer'),
    }, []));
    const events = await collect(router.run([r('a'), r('b')], req, { signal: signal() }));
    const types = events.map(e => e.type);
    expect(types).toEqual(['model', 'text', 'reset', 'switch', 'model', 'text', 'done']);
  });

  it('rests the whole provider when the daily free quota is used up', async () => {
    const calls: string[] = [];
    const router = new Router(() => fakeProvider({
      a: () => fails(new ProviderError('rate_limit', 'Rate limit exceeded: free-models-per-day', 429)),
      b: () => says('never asked'),
    }, calls));
    await expect(collect(router.run([r('a'), r('b')], req, { signal: signal() }))).rejects.toBeInstanceOf(AllModelsFailed);
    expect(calls).toEqual(['a']);
    expect(router.restingFor('mock', 'b')).toBe(3600);
  });

  it('treats an empty reply and broken JSON as failures', async () => {
    const router = new Router(() => fakeProvider({
      a: () => says('   '),
      b: () => says('Sure! Here is the plan: title is X'),
      c: () => says('```json\n{"title":"X","parts":[]}\n```'),
    }, []));
    const events = await collect(router.run([r('a'), r('b'), r('c')], req, { signal: signal(), json: true }));
    expect(events.filter(e => e.type === 'switch').map(e => e.type === 'switch' && e.reason)).toEqual(['empty', 'invalid_json']);
    const done = events.find(e => e.type === 'done');
    expect(done && done.type === 'done' && JSON.parse(done.text)).toEqual({ title: 'X', parts: [] });
    expect(events.some(e => e.type === 'text')).toBe(false);   // JSON tasks are not streamed
  });

  it('rests a model after two bad answers in a row, not after one', async () => {
    const calls: string[] = [];
    const router = new Router(() => fakeProvider({
      a: () => says('not json at all'),
      b: () => says('{"ok":true}'),
    }, calls));
    const run = () => collect(router.run([r('a'), r('b')], req, { signal: signal(), json: true }));
    await run();
    expect(router.restingFor('mock', 'a')).toBe(0);
    await run();
    expect(router.restingFor('mock', 'a')).toBe(600);
    calls.length = 0;
    await run();
    expect(calls).toEqual(['b']);
  });

  it('reports every attempt when all models fail', async () => {
    const router = new Router(() => fakeProvider({
      a: () => fails(new ProviderError('no_credit', 'insufficient credits', 402)),
    }, []));
    try {
      await collect(router.run([r('a')], req, { signal: signal() }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AllModelsFailed);
      expect((e as AllModelsFailed).attempts[0].reason).toBe('no_credit');
    }
  });

  it('stops at once when the user stops the call', async () => {
    const ac = new AbortController();
    const calls: string[] = [];
    const router = new Router(() => fakeProvider({
      a: async function* () { ac.abort(); throw new Error('aborted'); },
      b: () => says('should not run'),
    }, calls));
    await expect(collect(router.run([r('a'), r('b')], req, { signal: ac.signal }))).rejects.toThrow();
    expect(calls).toEqual(['a']);
  });
});

describe('reasoning text', () => {
  it('drops <think> blocks split across pieces', () => {
    const f = new ThinkFilter();
    const out = ['Hi <th', 'ink>secret plan</thi', 'nk>there', ' friend'].map(p => f.push(p)).join('') + f.flush();
    expect(out).toBe('Hi there friend');
  });
  it('keeps a lone "<" that is not a tag', () => {
    const f = new ThinkFilter();
    expect(f.push('a < b') + f.flush()).toBe('a < b');
  });
  it('finds JSON inside chatter', () => {
    expect(extractJSON('<think>hmm</think>Here: {"a":1} done')).toBe('{"a":1}');
    expect(extractJSON('no json here')).toBeNull();
  });
});
