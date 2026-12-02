export type Kind = 'topic' | 'material' | 'project';
export type Level = 'new' | 'basic' | 'comfortable';
export type Verdict = 'got_it' | 'partly' | 'not_yet';
export type Who = 'teacher' | 'you' | 'student';
/** What the learner meant a message as. */
export type Mode = 'answer' | 'ask' | 'reply';

export interface Usage { prompt: number; completion: number }

export interface Message {
  id: string;
  who: Who;
  /** Desk number for a classmate. */
  seat?: number;
  /** Classmate's name, kept so old lessons read right after the class changes. */
  name?: string;
  text: string;
  /** The question the teacher left for you. */
  check?: string;
  verdict?: Verdict;
  streaming?: boolean;
  /** The part's first explanation. Kept when the part restarts. */
  fixed?: boolean;
  mode?: Mode;
  /** A classmate's question that the teacher should answer. */
  toTeacher?: boolean;
  model?: string;
  /** Shown when a model failed and another one answered. */
  note?: string;
  usage?: Usage;
}

export interface Part {
  title: string;
  goal: string;
  refs: number[];
  say: string;
  check: string;
  good: string;
  verdict: Verdict | '';
  asked?: string[];
  /** Classmate questions asked because you were quiet, in this part. */
  idleAsks?: number;
  log: Message[];
}

export interface Lesson {
  id: string;
  kind: Kind;
  level: Level;
  goal: string;
  title: string;
  passages: string[];
  part: number;
  parts: Part[];
  /** Turns of each classmate, used to vary what they say. */
  turns: number[];
  usage: { requests: number; prompt: number; completion: number };
}

export const VERDICTS: Record<Verdict, string> = { got_it: 'Got it', partly: 'Partly there', not_yet: 'Not yet' };
export const LEVELS: Record<Level, string> = { new: 'completely new to this subject', basic: 'knows the basics', comfortable: 'comfortable and wants depth' };
