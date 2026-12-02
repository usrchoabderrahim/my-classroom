import { chat, ChatError, getRoster, reasonText, type ChatCall, type ChatResult, type Roster } from './api.ts';
import { MAX_SEATS, PERSONAS } from './class/personas.ts';
import { afterTeacher, pauseReason, quietAsker, type Next, type PauseReason, type TeacherTurn } from './class/turns.ts';
import { toPassages } from './lesson/material.ts';
import {
  gradePrompt, newQuestionPrompt, planPrompt, studentPrompt, teachPrompt, teacherPrompt, type TeacherTask,
} from './lesson/prompts.ts';
import type { Kind, Lesson, Level, Message, Mode, Part, Verdict } from './lesson/types.ts';
import { VERDICTS } from './lesson/types.ts';
import { listen } from './speech/mic.ts';
import { voice, type Speaker } from './speech/voice.ts';

/* One store for the whole room. Components read `store.state` and re-render on `subscribe`.
   Every call to a model goes through `call`, so usage and model names are always recorded. */

export interface Settings {
  /** AI classmates at the desks, 1 to 4. */
  seats: number;
  /** Ada speaks right after the teacher. */
  firstSpeaks: boolean;
  /** Seconds of quiet before another classmate asks. 0 turns it off. */
  quietSeconds: number;
  /** Quiet-time questions allowed in one part, to save free quota. */
  quietMax: number;
  /** Read every new message aloud, not only when you click an avatar. */
  readAloud: boolean;
}

export interface QuietClock { seat: number; leftMs: number; paused: PauseReason | null }

export interface State {
  lessons: Lesson[];
  current: string | null;
  /** Who the class is waiting for, and what they are doing. */
  busy: { who: 'teacher' | number; doing: string } | null;
  status: { text: string; error?: boolean } | null;
  mode: Mode;
  draft: string;
  goal: string;
  mic: { on: boolean; target: 'draft' | 'goal'; partial: string };
  roster: Roster | null;
  rosterError: string | null;
  /** The model that answered last, per role. */
  answered: { teacher?: string; seats: Array<string | undefined> };
  settings: Settings;
  quiet: QuietClock | null;
  speaking: Speaker | null;
  hidden: boolean;
  visit: { requests: number; prompt: number; completion: number };
}

const SAVE_KEY = 'my-classroom-v3';
const DEFAULTS: Settings = { seats: 2, firstSpeaks: true, quietSeconds: 60, quietMax: 2, readAloud: false };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isText = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;

function load(): { lessons: Lesson[]; settings: Settings } {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
    if (saved && Array.isArray(saved.lessons)) {
      return { lessons: saved.lessons, settings: { ...DEFAULTS, ...saved.settings } };
    }
  } catch { /* a broken save starts fresh */ }
  return { lessons: [], settings: { ...DEFAULTS } };
}

class Store {
  state: State;
  private listeners = new Set<() => void>();
  private ctl: AbortController | null = null;
  private stopMic: (() => void) | null = null;
  private lastTick = Date.now();
  private shownSecond = -1;

  constructor() {
    const saved = load();
    this.state = {
      lessons: saved.lessons, current: null, busy: null, status: null, mode: 'answer', draft: '', goal: '',
      mic: { on: false, target: 'draft', partial: '' },
      roster: null, rosterError: null, answered: { seats: [] }, settings: saved.settings,
      quiet: null, speaking: null, hidden: typeof document !== 'undefined' && document.hidden,
      visit: { requests: 0, prompt: 0, completion: 0 },
    };
    voice.onChange(who => { this.state.speaking = who; this.emit(); });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { this.state.hidden = document.hidden; this.emit(); });
      setInterval(() => this.tick(), 250);
    }
    void this.loadRoster();
  }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private version = 0;
  snapshot = () => this.version;
  emit() { this.version++; this.listeners.forEach(l => l()); }

  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      const clean = this.state.lessons.slice(0, 40).map(l => ({ ...l, parts: l.parts.map(p => ({ ...p, log: p.log.filter(m => !m.streaming) })) }));
      try { localStorage.setItem(SAVE_KEY, JSON.stringify({ lessons: clean, settings: this.state.settings })); }
      catch { this.setStatus('This browser is out of space for lessons. Export and delete old ones.', true); }
    }, 300);
  }

  // ---------- reading ----------
  lesson(): Lesson | null { return this.state.lessons.find(l => l.id === this.state.current) ?? null; }
  part(): Part | null { const l = this.lesson(); return l ? l.parts[l.part] : null; }
  lastFrom(who: 'teacher' | 'you' | number): Message | undefined {
    const p = this.part();
    if (!p) return undefined;
    return [...p.log].reverse().find(m => who === 'teacher' ? m.who === 'teacher' : who === 'you' ? m.who === 'you' : m.who === 'student' && m.seat === who);
  }
  lastClassmate(): Message | undefined {
    const p = this.part();
    return p ? [...p.log].reverse().find(m => m.who === 'student' && !m.streaming) : undefined;
  }

  setStatus(text: string | null, error = false) { this.state.status = text ? { text, error } : null; this.emit(); }

  // ---------- models ----------
  async loadRoster() {
    try { this.state.roster = await getRoster(); this.state.rosterError = null; }
    catch (e) { this.state.rosterError = (e as Error).message; }
    this.emit();
  }

  /** Which model a desk (or the teacher) will use next: the first one that is not resting. */
  plannedModel(who: 'teacher' | number): string | undefined {
    const r = this.state.roster;
    if (!r) return undefined;
    const list = who === 'teacher' ? r.teacher : r.seats[who] ?? [];
    return (list.find(m => !m.resting) ?? list[0])?.label;
  }

  hasModels() { return !!this.state.roster && this.state.roster.teacher.length > 0; }

  private async call(c: ChatCall, onText?: (t: string) => void): Promise<ChatResult> {
    const who: 'teacher' | number = c.role === 'teacher' ? 'teacher' : c.seat ?? 0;
    const r = await chat(c, {
      signal: this.ctl?.signal,
      onText,
      onSwitch: (from, reason, to) => this.setStatus(from + ' ' + reasonText(reason) + (to ? ', so ' + to + ' takes over.' : '.')),
    });
    if (who === 'teacher') this.state.answered.teacher = r.label;
    else this.state.answered.seats[who] = r.label;
    const add = (t: { requests: number; prompt: number; completion: number }) => {
      t.requests++; t.prompt += r.usage?.prompt ?? 0; t.completion += r.usage?.completion ?? 0;
    };
    add(this.state.visit);
    const l = this.lesson();
    if (l) add(l.usage);
    if (r.skipped.length) void this.loadRoster();   // show which models are resting now
    return r;
  }

  private noteFor(r: ChatResult) {
    return r.skipped.length ? 'Answered by ' + r.label + ' after ' + r.skipped.join(', ') + (r.skipped.length > 1 ? ' were' : ' was') + ' unavailable.' : undefined;
  }

  // ---------- running a turn ----------
  /** Runs one exchange the learner started, then whatever follows it, until it is the learner's turn. */
  private async conversation(first: () => Promise<Next>) {
    if (this.state.busy) return;
    if (!this.hasModels()) { this.setStatus('No models yet. Open Settings and add an NVIDIA or OpenRouter key.', true); return; }
    this.ctl = new AbortController();
    this.state.quiet = null;
    this.setStatus(null);
    try {
      let next = await first();
      while (next.type === 'student') {
        await this.voiceDone();
        next = await this.studentTurn(next.seat, false);
      }
    } catch (e) {
      const aborted = this.ctl?.signal.aborted;
      this.setStatus(aborted ? 'Stopped.' : e instanceof ChatError ? e.message : 'Something went wrong: ' + (e as Error).message + '. Your text is kept, so you can try again.', !aborted);
    } finally {
      this.state.busy = null;
      this.ctl = null;
      this.armQuiet();
      this.emit();
      this.save();
    }
  }

  stop() { this.ctl?.abort(); voice.stop(); }

  /** When reading aloud, the next speaker waits until the voice before them has finished. */
  private voiceDone(): Promise<void> {
    if (!this.state.settings.readAloud || this.state.speaking === null) return Promise.resolve();
    return new Promise(done => {
      const t = setTimeout(finish, 120_000);
      const off = voice.onChange(who => { if (who === null) finish(); });
      function finish() { clearTimeout(t); off(); done(); }
      this.ctl?.signal.addEventListener('abort', finish, { once: true });
    });
  }

  private read(who: Speaker, m: Message) {
    if (this.state.settings.readAloud) voice.say(who, m.text + (m.check ? ' Your turn. ' + m.check : ''));
  }

  private push(m: Omit<Message, 'id'>): Message {
    const msg = { id: newId(), ...m } as Message;
    this.part()!.log.push(msg);
    this.emit();
    return msg;
  }
  private drop(m: Message) {
    const p = this.part();
    if (!p) return;
    const i = p.log.indexOf(m);
    if (i >= 0) p.log.splice(i, 1);
  }

  // ---------- the teacher ----------
  private async teacherJSON<T>(purpose: string, messages: ChatCall['messages'], doing: string): Promise<{ data: T; r: ChatResult }> {
    this.state.busy = { who: 'teacher', doing };
    this.emit();
    const r = await this.call({ role: 'teacher', purpose, messages, json: true, maxTokens: 1400 });
    return { data: JSON.parse(r.text) as T, r };
  }

  private async teachPart(): Promise<Next> {
    const l = this.lesson()!, p = this.part()!;
    if (p.say) return { type: 'you' };
    const { data: d, r } = await this.teacherJSON<{ explanation?: string; check?: string; key?: string }>('teach', teachPrompt(l), 'is writing part ' + (l.part + 1) + ' on the board');
    if (!isText(d.explanation) || !isText(d.check)) throw new ChatError('The teacher\'s reply was missing the explanation. Press "Teach this part" to try again.');
    p.say = d.explanation; p.check = d.check; p.good = String(d.key ?? ''); p.asked = [p.check];
    const m: Message = { id: newId(), who: 'teacher', text: p.say, check: p.check, fixed: true, model: r.label, note: this.noteFor(r), usage: r.usage };
    p.log.unshift(m);
    this.emit();
    this.read('teacher', m);
    return afterTeacher('explain', this.shape());
  }

  private async grade(answer: string): Promise<Next> {
    const l = this.lesson()!, p = this.part()!;
    const { data: d, r } = await this.teacherJSON<{ verdict?: string; reply?: string }>('grade', gradePrompt(l, answer), 'is reading your answer');
    if (!isText(d.reply) || !d.verdict || !(d.verdict in VERDICTS)) throw new ChatError('The teacher\'s check came back incomplete. Send your answer again.');
    const verdict = d.verdict as Verdict;
    const m = this.push({ who: 'teacher', text: d.reply, verdict, model: r.label, note: this.noteFor(r), usage: r.usage });
    if (p.verdict !== 'got_it') p.verdict = verdict;
    this.read('teacher', m);
    return afterTeacher('grade', this.shape(), verdict);
  }

  private async teacherSays(task: TeacherTask, turn: TeacherTurn): Promise<Next> {
    const l = this.lesson()!;
    const messages = teacherPrompt(l, task);   // built before the streaming message joins the log
    this.state.busy = { who: 'teacher', doing: 'is talking' };
    const m = this.push({ who: 'teacher', text: '', streaming: true });
    try {
      const r = await this.call({ role: 'teacher', purpose: 'teacher-' + task.type, messages, maxTokens: 700 }, t => { m.text = t; this.emit(); });
      Object.assign(m, { text: r.text, streaming: false, model: r.label, note: this.noteFor(r), usage: r.usage });
      this.emit();
      this.read('teacher', m);
    } catch (e) { this.drop(m); throw e; }
    return afterTeacher(turn, this.shape());
  }

  private async newQuestion(): Promise<Next> {
    const l = this.lesson()!, p = this.part()!;
    const { data: d, r } = await this.teacherJSON<{ check?: string; key?: string }>('new-question', newQuestionPrompt(l), 'is writing a new question');
    if (!isText(d.check)) throw new ChatError('The new question came back empty. Try again.');
    p.check = d.check; p.good = String(d.key ?? ''); (p.asked ??= []).push(p.check);
    const m = this.push({ who: 'teacher', text: 'Here is a new question.', check: p.check, model: r.label, note: this.noteFor(r), usage: r.usage });
    this.state.mode = 'answer';
    this.read('teacher', m);
    return afterTeacher('new-question', this.shape());
  }

  // ---------- the classmates ----------
  private async studentTurn(seat: number, toTeacher: boolean): Promise<Next> {
    const l = this.lesson()!;
    if (seat >= this.state.settings.seats) return { type: 'you' };
    const persona = PERSONAS[seat];
    const messages = studentPrompt(l, seat, toTeacher);
    this.state.busy = { who: seat, doing: toTeacher ? 'is raising a hand' : 'is thinking' };
    const m = this.push({ who: 'student', seat, name: persona.name, text: '', streaming: true, toTeacher });
    try {
      const r = await this.call({ role: 'student', seat, purpose: 'student', messages, maxTokens: 220 }, t => { m.text = t; this.emit(); });
      Object.assign(m, { text: r.text, streaming: false, model: r.label, note: this.noteFor(r), usage: r.usage });
      l.turns[seat] = (l.turns[seat] ?? 0) + 1;
      this.emit();
      this.read(seat, m);
    } catch (e) { this.drop(m); throw e; }
    if (!toTeacher) {
      this.state.mode = 'reply';
      return { type: 'you' };
    }
    await this.voiceDone();
    return this.teacherSays({ type: 'answer-student', to: { name: persona.name, text: m.text } }, 'answer-student');
  }

  private shape() { return { seats: this.state.settings.seats, firstSpeaks: this.state.settings.firstSpeaks }; }

  // ---------- quiet time ----------
  private armQuiet() {
    const l = this.lesson(), p = this.part();
    const s = this.state.settings;
    if (!l || !p || !p.say || !s.quietSeconds) { this.state.quiet = null; return; }
    const seat = quietAsker(s.seats, p.idleAsks ?? 0, s.quietMax);
    this.state.quiet = seat === null ? null : { seat, leftMs: s.quietSeconds * 1000, paused: null };
    this.lastTick = Date.now();
  }

  private tick() {
    const now = Date.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    const q = this.state.quiet;
    if (!q) return;
    const paused = pauseReason({
      busy: !!this.state.busy, typing: this.state.draft.trim().length > 0, mic: this.state.mic.on,
      voice: this.state.speaking !== null, hidden: this.state.hidden,
    });
    if (paused !== q.paused) { q.paused = paused; this.emit(); }
    if (paused) return;
    q.leftMs -= dt;
    if (q.leftMs <= 0) { this.quietAsk(q); return; }
    const second = Math.ceil(q.leftMs / 1000);
    if (second !== this.shownSecond) { this.shownSecond = second; this.emit(); }
  }

  private quietAsk(q: QuietClock) {
    const p = this.part();
    this.state.quiet = null;
    if (p) p.idleAsks = (p.idleAsks ?? 0) + 1;
    void this.conversation(() => this.studentTurn(q.seat, true));
  }

  /** "Ask now" on the waiting desk. */
  askNow() {
    const q = this.state.quiet;
    if (q && !this.state.busy) { voice.stop(); this.quietAsk(q); }
  }

  // ---------- what the learner does ----------
  async startLesson(input: { kind: Kind; goal: string; material: string; level: Level }) {
    const passages = input.kind === 'material' ? toPassages(input.material) : [];
    voice.stop();
    await this.conversation(async () => {
      this.state.busy = { who: 'teacher', doing: 'is planning your lesson' };
      this.emit();
      const r = await this.call({ role: 'teacher', purpose: 'plan', messages: planPrompt(input.kind, input.level, input.goal, passages), json: true, maxTokens: 1400 });
      const d = JSON.parse(r.text) as { title?: string; parts?: Array<{ title?: string; goal?: string; passages?: number[] }> };
      if (!isText(d.title) || !Array.isArray(d.parts) || !d.parts.length || !d.parts.every(x => x && isText(x.title))) {
        throw new ChatError('The lesson plan came back incomplete. Press Start class again.');
      }
      const lesson: Lesson = {
        id: newId(), kind: input.kind, level: input.level, goal: input.goal, title: d.title.slice(0, 90), passages, part: 0,
        turns: [], usage: { requests: 1, prompt: r.usage?.prompt ?? 0, completion: r.usage?.completion ?? 0 },
        parts: d.parts.slice(0, 8).map(x => ({
          title: String(x.title).slice(0, 90), goal: String(x.goal ?? ''),
          refs: (Array.isArray(x.passages) ? x.passages : []).filter(n => Number.isInteger(n) && n >= 1 && n <= passages.length).slice(0, 4),
          say: '', check: '', good: '', verdict: '', log: [],
        })),
      };
      this.state.lessons.unshift(lesson);
      this.state.current = lesson.id;
      this.state.goal = '';
      this.state.mode = 'answer';
      this.emit();
      return this.teachPart();
    });
  }

  teach() { voice.stop(); void this.conversation(() => this.teachPart()); }

  send() {
    const text = this.state.draft.trim();
    if (!text) { this.setStatus('Type or say something first. A guess is fine.'); return; }
    if (this.state.busy) return;
    this.stopListening();
    voice.stop();
    const mode = this.state.mode;
    const mate = this.lastClassmate();
    void this.conversation(async () => {
      // The prompt is built before your line joins the log, so it is not sent twice.
      const running = mode === 'answer' ? this.grade(text)
        : mode === 'reply' && mate ? this.teacherSays({ type: 'reply', text, to: { name: mate.name ?? 'Classmate', text: mate.text } }, 'answer-you')
        : this.teacherSays({ type: 'ask', text }, 'answer-you');
      // Your line goes above the teacher's reply that has started arriving.
      const log = this.part()!.log;
      const mine: Message = { id: newId(), who: 'you', text, mode };
      const at = log.length && log[log.length - 1].streaming ? log.length - 1 : log.length;
      log.splice(at, 0, mine);
      this.state.draft = '';
      this.emit();
      try {
        const next = await running;
        if (mode !== 'answer') this.state.mode = 'answer';
        return next;
      } catch (e) {
        this.drop(mine);
        this.state.draft = text;
        throw e;
      }
    });
  }

  simpler() { voice.stop(); void this.conversation(() => this.teacherSays({ type: 'simpler' }, 'simpler')); }
  newQuestionNow() { voice.stop(); void this.conversation(() => this.newQuestion()); }
  checkClassmate(m: Message) {
    voice.stop();
    void this.conversation(() => this.teacherSays({ type: 'check', to: { name: m.name ?? 'Classmate', text: m.text } }, 'check'));
  }
  callOn(seat: number) {
    voice.stop();
    void this.conversation(() => this.studentTurn(seat, seat !== 0));
  }

  restartPart() {
    const p = this.part();
    if (!p || this.state.busy) return;
    voice.stop();
    p.log = p.log.filter(m => m.fixed);
    if (p.log[0]) p.log[0].check = p.check;
    p.verdict = ''; p.idleAsks = 0;
    this.state.mode = 'answer'; this.state.draft = '';
    this.setStatus('This part is clear. Ask or answer again.');
    this.armQuiet();
    this.save();
  }

  goTo(i: number) {
    const l = this.lesson();
    if (!l || this.state.busy || i < 0 || i >= l.parts.length) return;
    this.stopListening(); voice.stop();
    l.part = i; this.state.mode = 'answer'; this.state.draft = ''; this.setStatus(null);
    this.armQuiet();
    this.emit();
    if (!this.part()!.say) this.teach();
  }

  open(id: string) {
    if (this.state.busy) return;
    this.stopListening(); voice.stop();
    this.state.current = id; this.state.mode = 'answer'; this.state.draft = ''; this.setStatus(null);
    this.armQuiet();
    this.emit();
  }

  home() {
    if (this.state.busy) this.stop();
    this.stopListening(); voice.stop();
    this.state.current = null; this.state.quiet = null; this.state.draft = ''; this.setStatus(null);
    this.emit();
  }

  remove(id: string) {
    this.state.lessons = this.state.lessons.filter(l => l.id !== id);
    if (this.state.current === id) this.state.current = null;
    this.emit(); this.save();
  }

  setMode(mode: Mode) { this.state.mode = mode; this.emit(); }
  setDraft(text: string) { this.state.draft = text; this.emit(); }
  setGoal(text: string) { this.state.goal = text; this.emit(); }

  setSettings(patch: Partial<Settings>) {
    Object.assign(this.state.settings, patch);
    this.state.settings.seats = Math.max(1, Math.min(MAX_SEATS, this.state.settings.seats));
    if (patch.readAloud === false) voice.stop();
    if ('seats' in patch || 'quietSeconds' in patch || 'quietMax' in patch) { if (!this.state.busy) this.armQuiet(); }
    this.emit(); this.save();
  }

  /** Clicking an avatar reads that person's last words in this part; clicking again stops. */
  speak(who: Speaker) {
    if (this.state.speaking === who) { voice.stop(); return; }
    const m = who === 'you' ? this.lastFrom('you') : this.lastFrom(who as 'teacher' | number);
    if (!m || m.streaming) { this.setStatus(who === 'teacher' ? 'The teacher has not said anything in this part yet.' : 'Nothing to read yet.'); return; }
    voice.say(who, m.text + (m.check ? ' Your turn. ' + m.check : ''));
  }

  // ---------- microphone ----------
  toggleMic(target: 'draft' | 'goal') {
    if (this.state.mic.on) { this.stopListening(); return; }
    voice.stop();
    this.state.mic = { on: true, target, partial: '' };
    this.emit();
    this.stopMic = listen({
      onPartial: t => { this.state.mic.partial = t; this.emit(); },
      onFinal: t => {
        const key = this.state.mic.target;
        const now = this.state[key];
        this.state[key] = (now ? now.replace(/\s*$/, ' ') + t.trim() : t.trim()).slice(0, 12000);
        this.emit();
      },
      onEnd: error => {
        this.state.mic = { on: false, target, partial: '' };
        this.stopMic = null;
        if (error) this.setStatus(error, true); else this.emit();
      },
    });
  }
  stopListening() { this.stopMic?.(); }

  // ---------- notes and backup ----------
  notes(): string {
    const l = this.lesson();
    if (!l) return '';
    const lines = ['My Classroom notes: ' + l.title, 'What I asked for: ' + (l.goal || 'study my material'), ''];
    l.parts.forEach((p, i) => {
      lines.push((i + 1) + '. ' + p.title + ' - ' + (p.verdict ? VERDICTS[p.verdict] : p.say ? 'taught, not answered' : 'not started'));
      const mine = p.log.filter(m => m.who === 'you' && m.mode === 'answer');
      if (p.check) lines.push('   Task: ' + p.check);
      if (mine.length) lines.push('   My last answer: ' + mine[mine.length - 1].text);
    });
    lines.push('', 'Continue from these notes. Help me practise and review my work. Give hints before solutions.');
    return lines.join('\n');
  }

  exportAll(): string {
    return JSON.stringify({ app: 'my-classroom', version: 3, lessons: this.state.lessons }, null, 1);
  }

  importAll(text: string): number {
    const data = JSON.parse(text);
    const list: Lesson[] = (data?.lessons ?? []).filter((l: Lesson) => l && typeof l.id === 'string' && Array.isArray(l.parts) && l.parts.length);
    const known = new Set(this.state.lessons.map(l => l.id));
    for (const l of list) {
      l.turns ??= []; l.usage ??= { requests: 0, prompt: 0, completion: 0 };
      if (!known.has(l.id)) this.state.lessons.push(l);
    }
    this.state.lessons.sort((a, b) => b.id.localeCompare(a.id));
    this.emit(); this.save();
    return list.length;
  }
}

export const store = new Store();
export type { Speaker };
