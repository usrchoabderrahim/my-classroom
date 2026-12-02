import { config } from './config.ts';
import { mock } from './providers/mock.ts';
import { nvidia } from './providers/nvidia.ts';
import { openrouter, OPENROUTER_FREE_ROUTER } from './providers/openrouter.ts';
import type { ModelInfo, Provider, ProviderId } from './providers/types.ts';
import { assignRoles, seatChain, type Ranked, type Roles } from './ranking.ts';

/* The catalog asks each provider that has a key which free chat models it offers today,
   then ranks them into a teacher list and a student list. It refreshes every 30 minutes. */

const REFRESH_MS = 30 * 60_000;
const LIST_TIMEOUT_MS = 15_000;

export const PROVIDERS: Record<ProviderId, Provider> = { nvidia, openrouter, mock };

export function activeProviders(): Provider[] {
  if (config.mock) return [mock];
  return [nvidia, openrouter].filter(p => p.configured());
}

const FREE_ROUTER: Ranked = { provider: 'openrouter', id: OPENROUTER_FREE_ROUTER, label: 'openrouter free router', score: 0, reasoning: false };

export class Catalog {
  roles: Roles = { teacher: [], students: [], lightCount: 0 };
  errors: Array<{ provider: ProviderId; message: string }> = [];
  updatedAt = 0;
  private hasFreeRouter = false;
  private loading: Promise<void> | null = null;

  refresh(): Promise<void> {
    if (!this.loading) {
      this.loading = this.load().finally(() => { this.loading = null; });
    }
    return this.loading;
  }

  /** Refreshes in the background when the lists are old; waits only if there is nothing yet. */
  async ready(): Promise<void> {
    if (!this.updatedAt) return this.refresh();
    if (Date.now() - this.updatedAt > REFRESH_MS) void this.refresh();
  }

  private async load() {
    const providers = activeProviders();
    const errors: Catalog['errors'] = [];
    const lists = await Promise.all(providers.map(async p => {
      try {
        return await p.listModels(AbortSignal.timeout(LIST_TIMEOUT_MS));
      } catch (e) {
        errors.push({ provider: p.id, message: (e as Error).message.slice(0, 200) });
        return [] as ModelInfo[];
      }
    }));
    const all = lists.flat();
    this.hasFreeRouter = all.some(m => m.id === OPENROUTER_FREE_ROUTER);
    this.roles = assignRoles(all.filter(m => m.id !== OPENROUTER_FREE_ROUTER));
    this.errors = errors;
    this.updatedAt = Date.now();
  }

  teacherChain(): Ranked[] {
    return this.withRouter(this.roles.teacher);
  }

  studentChain(seat: number): Ranked[] {
    return this.withRouter(seatChain(this.roles, seat));
  }

  private withRouter(list: Ranked[]): Ranked[] {
    return this.hasFreeRouter ? [...list, FREE_ROUTER] : list;
  }
}
