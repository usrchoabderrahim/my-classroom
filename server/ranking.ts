import type { ModelInfo } from './providers/types.ts';

/* How strong is a model? Free catalogs change every month, so there is no fixed list of ids.
   A model is scored from what its name says: its size (a 550B model beats a 30B one), whether it
   is a mixture of experts (only some of it works per word), and a few known family names.
   The strongest model teaches. Lighter models sit at the desks. */

export interface Ranked extends ModelInfo {
  score: number;
  reasoning: boolean;
}

/** Families whose names carry no size. Scores sit on the same scale as sizeScore. */
const KNOWN: Array<[RegExp, number]> = [
  [/kimi-k\d[\w.]*-pro/i, 85],
  [/qwen\d?[\w.-]*-max/i, 84],
  [/deepseek-(v\d|chat)/i, 80],
  [/kimi-k\d/i, 76],
  [/glm-\d[\w.]*-flash/i, 56],
  [/glm-\d/i, 72],
  [/step-\d/i, 70],
  [/minimax-m\d[\w.]*-flash/i, 58],
  [/minimax-m\d/i, 70],
  [/ernie-[\d.]+-flash/i, 52],
  [/ernie/i, 66],
  [/flint/i, 45],
];

const STRONG_HINT = /\b(pro|ultra|large|max|opus)\b/i;
const LIGHT_HINT = /\b(flash|lightning|lite|mini|small|haiku)\b/i;
const TINY_HINT = /\b(nano|bolt|xs|tiny|micro)\b/i;

/** Parameters in billions from names such as "550b-a55b", "1t-a52b", "30b-a3b", "e4b" or "8b". */
export function parseSize(id: string): { total: number; active?: number } | null {
  const name = id.toLowerCase().replace(/[_:]/g, '-');
  const moe = name.match(/(\d+(?:\.\d+)?)([bt])-a(\d+(?:\.\d+)?)b\b/);
  if (moe) {
    const total = Number(moe[1]) * (moe[2] === 't' ? 1000 : 1);
    return { total, active: Number(moe[3]) };
  }
  const plain = name.match(/(?:^|[-/])e?(\d+(?:\.\d+)?)([bt])\b/);
  if (plain) return { total: Number(plain[1]) * (plain[2] === 't' ? 1000 : 1) };
  return null;
}

/** 10 points per doubling: 8B = 30, 30B = 49, 120B = 69, 1T = 100. A mixture of experts counts between its total and its active size. */
function sizeScore(size: { total: number; active?: number }) {
  const effective = size.active ? Math.sqrt(size.total * size.active) : size.total;
  return 10 * Math.log2(Math.max(effective, 1));
}

export function scoreModel(m: ModelInfo): Ranked {
  const words = m.id.replace(/[/:_.]/g, '-');
  const reasoning = /reason|thinking|\br1\b/i.test(words);
  let score: number;
  const known = KNOWN.find(([re]) => re.test(m.id));
  const size = parseSize(m.id);
  if (known) score = known[1];
  else if (size) score = sizeScore(size);
  else if (TINY_HINT.test(words)) score = 30;
  else if (LIGHT_HINT.test(words)) score = 45;
  else if (STRONG_HINT.test(words)) score = 75;
  else score = 55;
  if (/preview/i.test(words)) score -= 2;
  if (/coder|laguna|starcoder|codestral/i.test(words)) score -= 10;  // code specialists teach other subjects worse
  return { ...m, score: Math.round(score * 10) / 10, reasoning };
}

export interface Roles {
  /** Strongest first. The teacher starts at the top and falls down the list. */
  teacher: Ranked[];
  /** Lighter models for the desks, fastest-but-capable first, then the teacher's models as a last resort. */
  students: Ranked[];
  /** How many of `students` are the lighter group. Desks start inside it. */
  lightCount: number;
}

/**
 * Splits the catalog into a teacher list and a student list.
 * The top third (at least one model) is kept for the teacher. Students get the rest,
 * with slow reasoning models moved back. Each list then continues with the other list,
 * so a call can still fall back when its own group is used up.
 */
export function assignRoles(models: ModelInfo[]): Roles {
  const ranked = models.map(scoreModel).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  if (ranked.length <= 1) return { teacher: ranked, students: ranked, lightCount: ranked.length };
  const cut = Math.max(1, Math.ceil(ranked.length / 3));
  const strong = ranked.slice(0, cut);
  const studentScore = (m: Ranked) => m.score - (m.reasoning ? 8 : 0);
  const light = ranked.slice(cut).sort((a, b) => studentScore(b) - studentScore(a) || a.id.localeCompare(b.id));
  return {
    teacher: [...strong, ...light],
    students: [...light, ...[...strong].reverse()],
    lightCount: light.length,
  };
}

/** The list one desk tries: it starts at its own model inside the lighter group, so classmates
    sound different, wraps around that group, then falls back to the teacher's models. */
export function seatChain(roles: Roles, seat: number): Ranked[] {
  const n = roles.lightCount;
  if (!n) return roles.students;
  const band = roles.students.slice(0, n);
  const start = seat % n;
  return [...band.slice(start), ...band.slice(0, start), ...roles.students.slice(n)];
}
