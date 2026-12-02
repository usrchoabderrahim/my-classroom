import { describe, expect, it } from 'vitest';
import { assignRoles, parseSize, scoreModel, seatChain } from '../server/ranking.ts';
import type { ModelInfo } from '../server/providers/types.ts';

const m = (id: string, provider: ModelInfo['provider'] = 'nvidia'): ModelInfo => ({ provider, id, label: id.split('/').pop()! });

describe('parseSize', () => {
  it('reads plain, mixture-of-experts and trillion sizes', () => {
    expect(parseSize('google/gemma-3-12b-it')).toEqual({ total: 12 });
    expect(parseSize('nvidia/nemotron-3-ultra-550b-a55b')).toEqual({ total: 550, active: 55 });
    expect(parseSize('mistralai/mistral-large-4-1t-a52b')).toEqual({ total: 1000, active: 52 });
    expect(parseSize('nvidia/nemotron-3.5-bolt-e4b')).toEqual({ total: 4 });
    expect(parseSize('liquid/lfm-3-1.7b:free')).toEqual({ total: 1.7 });
    expect(parseSize('z-ai/glm-5.3-flash')).toBeNull();
  });
});

describe('scoreModel', () => {
  it('ranks bigger models higher', () => {
    expect(scoreModel(m('nvidia/nemotron-3-ultra-550b-a55b')).score).toBeGreaterThan(scoreModel(m('google/gemma-3-12b-it')).score);
    expect(scoreModel(m('google/gemma-3-12b-it')).score).toBeGreaterThan(scoreModel(m('google/gemma-3-4b-it')).score);
  });
  it('counts a mixture of experts below its total size', () => {
    expect(scoreModel(m('nvidia/nemotron-3.5-lightning-30b-a3b')).score).toBeLessThan(scoreModel(m('x/dense-30b')).score);
  });
  it('flags reasoning models', () => {
    expect(scoreModel(m('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning')).reasoning).toBe(true);
    expect(scoreModel(m('google/gemma-3-12b-it')).reasoning).toBe(false);
  });
});

describe('assignRoles', () => {
  const catalog = [
    'google/gemma-3-4b-it', 'moonshotai/kimi-k3.1-pro', 'google/gemma-3-12b-it', 'nvidia/nemotron-3.5-lightning-30b-a3b',
    'mistralai/mistral-large-4-1t-a52b', 'nvidia/nemotron-3-ultra-550b-a55b',
  ].map(id => m(id));

  it('gives the teacher the strongest model and the desks lighter ones', () => {
    const roles = assignRoles(catalog);
    expect(roles.teacher[0].id).toBe('moonshotai/kimi-k3.1-pro');
    const teacherTop = roles.teacher[0].score;
    for (const s of roles.students.slice(0, roles.lightCount)) expect(s.score).toBeLessThan(teacherTop);
    expect(roles.lightCount).toBe(4);
  });

  it('keeps every model reachable from both lists for fallback', () => {
    const roles = assignRoles(catalog);
    expect(new Set(roles.teacher.map(x => x.id)).size).toBe(catalog.length);
    expect(new Set(roles.students.map(x => x.id)).size).toBe(catalog.length);
  });

  it('starts each desk on a different light model', () => {
    const roles = assignRoles(catalog);
    const firsts = [0, 1, 2, 3].map(seat => seatChain(roles, seat)[0].id);
    expect(new Set(firsts).size).toBe(4);
    expect(seatChain(roles, 2)).toHaveLength(catalog.length);
  });

  it('works with a single model', () => {
    const roles = assignRoles([m('google/gemma-3-12b-it')]);
    expect(roles.teacher).toHaveLength(1);
    expect(seatChain(roles, 3)[0].id).toBe('google/gemma-3-12b-it');
  });
});
