import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

/* Settings come from .env, and keys pasted in the app are kept in data/keys.json.
   Both stay on this computer. The browser only ever sees a masked key. */

try { process.loadEnvFile(resolve('.env')); } catch { /* no .env file is fine */ }

export type KeyProvider = 'nvidia' | 'openrouter';
export const KEY_PROVIDERS: KeyProvider[] = ['nvidia', 'openrouter'];
const ENV_NAMES: Record<KeyProvider, string> = { nvidia: 'NVIDIA_API_KEY', openrouter: 'OPENROUTER_API_KEY' };
const STORE = resolve('data/keys.json');

export const config = {
  // API_PORT, not PORT: hosts and dev tools often set PORT for the web app itself.
  port: Number(process.env.API_PORT || 8787),
  host: '127.0.0.1',
  mock: process.argv.includes('--mock') || process.env.MOCK === '1',
};

type Stored = Partial<Record<KeyProvider, string>>;
let stored: Stored = {};
if (existsSync(STORE)) {
  try { stored = JSON.parse(readFileSync(STORE, 'utf8')) as Stored; } catch { stored = {}; }
}

export function keyFor(p: KeyProvider): string | undefined {
  return stored[p] || process.env[ENV_NAMES[p]]?.trim() || undefined;
}

export function keySource(p: KeyProvider): 'app' | 'env' | null {
  if (stored[p]) return 'app';
  if (process.env[ENV_NAMES[p]]?.trim()) return 'env';
  return null;
}

export function mask(key: string | undefined): string | null {
  if (!key) return null;
  return key.length <= 10 ? '••••' : key.slice(0, 6) + '…' + key.slice(-4);
}

export function saveKey(p: KeyProvider, key: string | null) {
  if (key) stored[p] = key.trim();
  else delete stored[p];
  mkdirSync(dirname(STORE), { recursive: true });
  writeFileSync(STORE, JSON.stringify(stored, null, 2), { mode: 0o600 });
}
