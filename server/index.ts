import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { Catalog, PROVIDERS } from './catalog.ts';
import { config, KEY_PROVIDERS, keyFor, keySource, mask, saveKey, type KeyProvider } from './config.ts';
import type { ChatMessage } from './providers/types.ts';
import { AllModelsFailed, Router } from './router.ts';

const catalog = new Catalog();
const router = new Router(id => PROVIDERS[id]);
const app = new Hono();

/* Only this computer may call the API. Checking Host and Origin stops other websites
   from reaching the server through the browser (DNS rebinding or a forged form). */
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
app.use('/api/*', async (c, next) => {
  const host = c.req.header('host') ?? '';
  const origin = c.req.header('origin');
  if (!LOCAL.test(host)) return c.json({ error: 'This server only answers this computer.' }, 403);
  if (origin && !LOCAL.test(origin.replace(/^https?:\/\//, ''))) return c.json({ error: 'Cross-site requests are refused.' }, 403);
  if (c.req.method !== 'GET' && !c.req.header('content-type')?.includes('application/json')) {
    return c.json({ error: 'Send JSON.' }, 415);
  }
  await next();
});

app.get('/api/health', c => c.json({ ok: true }));

const MAX_SEATS = 4;

app.get('/api/roster', async c => {
  await catalog.ready();
  const view = (list: ReturnType<Catalog['teacherChain']>) => list.map(m => ({
    provider: m.provider, model: m.id, label: m.label, score: m.score, resting: router.restingFor(m.provider, m.id),
  }));
  return c.json({
    mock: config.mock,
    providers: KEY_PROVIDERS.map(p => ({
      id: p, name: PROVIDERS[p].name, configured: !!keyFor(p), source: keySource(p), masked: mask(keyFor(p)),
    })),
    teacher: view(catalog.teacherChain()),
    seats: Array.from({ length: MAX_SEATS }, (_, seat) => view(catalog.studentChain(seat))),
    errors: catalog.errors,
    updatedAt: catalog.updatedAt,
  });
});

app.put('/api/keys', async c => {
  const body = await c.req.json().catch(() => null) as { provider?: string; key?: string | null } | null;
  const provider = body?.provider as KeyProvider;
  if (!KEY_PROVIDERS.includes(provider)) return c.json({ error: 'Unknown provider.' }, 400);
  const key = typeof body?.key === 'string' ? body.key.trim() : null;
  if (key && (key.length < 20 || key.length > 300 || /\s/.test(key))) return c.json({ error: 'That does not look like an API key.' }, 400);
  saveKey(provider, key || null);
  router.clear();
  await catalog.refresh();
  return c.json({ ok: true, masked: mask(keyFor(provider)) });
});

app.post('/api/refresh', async c => {
  router.clear();
  await catalog.refresh();
  return c.json({ ok: true });
});

interface ChatBody {
  role: 'teacher' | 'student';
  seat?: number;
  purpose?: string;
  messages: ChatMessage[];
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

function validChat(b: any): b is ChatBody {
  return b && (b.role === 'teacher' || b.role === 'student')
    && Array.isArray(b.messages) && b.messages.length > 0 && b.messages.length <= 40
    && b.messages.every((m: any) => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    && b.messages.reduce((n: number, m: ChatMessage) => n + m.content.length, 0) <= 120_000;
}

app.post('/api/chat', async c => {
  const body = await c.req.json().catch(() => null);
  if (!validChat(body)) return c.json({ error: 'The request is not a chat the class can send.' }, 400);
  await catalog.ready();
  const seat = Math.max(0, Math.min(MAX_SEATS - 1, Math.floor(Number(body.seat) || 0)));
  const chain = body.role === 'teacher' ? catalog.teacherChain() : catalog.studentChain(seat);
  if (!chain.length) {
    return c.json({ error: config.mock ? 'The mock provider has no models.' : 'No models yet. Add an NVIDIA or OpenRouter key in Settings.' }, 503);
  }

  return streamSSE(c, async stream => {
    const ac = new AbortController();
    stream.onAbort(() => ac.abort());
    const tag = body.role + (body.role === 'student' ? ' ' + seat : '') + ' ' + (body.purpose ?? '');
    try {
      const run = router.run(chain, {
        messages: body.messages,
        purpose: body.purpose,
        maxTokens: Math.min(Math.max(Number(body.maxTokens) || 900, 64), 2000),
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      }, { signal: ac.signal, json: !!body.json });
      for await (const ev of run) {
        if (ev.type === 'switch') console.log(`[${tag}] ${ev.from.label} failed (${ev.reason}): ${ev.message}`);
        if (ev.type === 'done') console.log(`[${tag}] answered by ${ev.provider}/${ev.model}`);
        await stream.writeSSE({ event: ev.type, data: JSON.stringify(ev) });
      }
    } catch (e) {
      if (ac.signal.aborted) return;
      const message = e instanceof AllModelsFailed ? e.message : 'The server failed: ' + (e as Error).message;
      console.log(`[${tag}] ${message}`);
      await stream.writeSSE({ event: 'error', data: JSON.stringify({ type: 'error', message, retryIn: e instanceof AllModelsFailed ? e.retryInSeconds : undefined }) });
    }
  });
});

// In production (npm run build, then npm start) the server also serves the built web app.
if (existsSync('dist/index.html')) {
  app.use('/*', serveStatic({ root: './dist' }));
  const page = readFileSync('dist/index.html', 'utf8');
  app.get('*', c => c.html(page));
}

serve({ fetch: app.fetch, hostname: config.host, port: config.port }, info => {
  console.log(`My Classroom API on http://${config.host}:${info.port}` + (config.mock ? ' (mock models)' : ''));
  void catalog.refresh().then(() => {
    const t = catalog.teacherChain()[0];
    console.log(t ? `Teacher model: ${t.id} (${t.provider})` : 'No models yet: add an NVIDIA or OpenRouter key.');
    for (const e of catalog.errors) console.log(`Could not list ${e.provider} models: ${e.message}`);
  });
});
