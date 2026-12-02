import { ProviderError, type ChatRequest, type ModelInfo, type Provider } from './types.ts';

/* A fake provider for trying the app without keys: `npm run dev:mock`.
   "flaky-pro" answers one call in three with a 429, so the fallback can be seen working. */

const MODELS: ModelInfo[] = [
  { provider: 'mock', id: 'mock/flaky-pro-600b', label: 'flaky-pro-600b' },
  { provider: 'mock', id: 'mock/teacher-ultra-400b', label: 'teacher-ultra-400b' },
  { provider: 'mock', id: 'mock/scholar-large-120b', label: 'scholar-large-120b' },
  { provider: 'mock', id: 'mock/student-lightning-30b', label: 'student-lightning-30b' },
  { provider: 'mock', id: 'mock/student-mini-12b', label: 'student-mini-12b' },
  { provider: 'mock', id: 'mock/student-nano-8b', label: 'student-nano-8b' },
];

let flakyCalls = 0;
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }, { once: true });
});

function lastUser(req: ChatRequest) {
  return [...req.messages].reverse().find(m => m.role === 'user')?.content ?? '';
}

function reply(req: ChatRequest): string {
  const ask = lastUser(req);
  const all = req.messages.map(m => m.content).join('\n');
  switch (req.purpose) {
    case 'plan':
      return JSON.stringify({
        title: 'Binary search, from zero',
        parts: [
          { title: 'Why sorted data helps', goal: 'Explain why a sorted list lets you skip half the work.', passages: [] },
          { title: 'The halving step', goal: 'Run one step of binary search by hand.', passages: [] },
          { title: 'Writing the loop', goal: 'Write a binary search loop in Python.', passages: [] },
          { title: 'Edge cases', goal: 'Handle empty lists and missing values.', passages: [] },
        ],
      });
    case 'teach':
      return JSON.stringify({
        explanation: 'Imagine a phone book with 1,000 names in order. You open it in the middle. If the name you want comes later in the alphabet, you can ignore the whole first half.\n\nThat is the idea of binary search: each look cuts the remaining pages in half. 1,000 becomes 500, then 250, then 125. After about 10 looks you have found the name.\n\n```python\nlow, high = 0, len(names) - 1\nmid = (low + high) // 2\n```',
        check: 'With 64 sorted items, how many halvings does it take at most to find one item? Explain how you got the number.',
        key: '6 halvings, because 2^6 = 64; mention halving each time.',
      });
    case 'grade':
      return JSON.stringify({ verdict: /6|six/i.test(ask) ? 'got_it' : 'partly', reply: /6|six/i.test(ask) ? 'Yes, 6. Each look halves the list: 64, 32, 16, 8, 4, 2, 1. In real systems this is why a database index can find one row among millions in a few dozen steps.' : 'You are on the right track with halving. Hint: count how many times you can divide 64 by 2 before you reach 1. Try again.' });
    case 'new-question':
      return JSON.stringify({ check: 'Why does binary search fail on an unsorted list? Give a tiny example.', key: 'Halving relies on order; example with a list where the target is in the discarded half.' });
    case 'student':
      if (/Play Ada/.test(all)) return 'One thing nobody said: binary search needs random access. On a linked list you cannot jump to the middle cheaply. Would binary search still be fast there?';
      if (/Play Bo/.test(all)) return 'Sorry if this is basic, but what does "sorted" mean if the list has words and numbers mixed together?';
      if (/Play Cy/.test(all)) return 'How do we know it is about 10 looks for 1,000 names? Is that a guess, or can we prove it?';
      return 'Where would I actually use this at work, outside of interview questions?';
    default:
      return 'Good question. Think of the list as pages in a book: each look throws away the half that cannot contain your answer. That only works when the pages are in order, which is why sorting comes first. Does that make sense?';
  }
}

export const mock: Provider = {
  id: 'mock',
  name: 'Mock',
  configured: () => true,
  async listModels() { return MODELS; },
  async *chat(model, req, signal) {
    await sleep(350, signal);
    if (model === 'mock/flaky-pro-600b' && flakyCalls++ % 3 === 0) {
      throw new ProviderError('rate_limit', 'Mock quota reached for flaky-pro', 429, 20);
    }
    const text = reply(req);
    const words = text.split(/(?<=\s)/);
    for (const w of words) {
      await sleep(12, signal);
      yield { type: 'text', text: w };
    }
    yield { type: 'usage', prompt: Math.ceil(JSON.stringify(req.messages).length / 4), completion: Math.ceil(text.length / 4) };
  },
};
