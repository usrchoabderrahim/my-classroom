/* Who speaks next. Pure functions, so the rules can be tested without a browser.

   1. The teacher finishes talking.
   2. Ada (desk 1) speaks to you right away: a detail you may have missed, and a question.
   3. It is your turn. You answer, ask, or reply to Ada.
   4. If you stay quiet for the wait time (60 s by default), another classmate asks the teacher a
      question, and the teacher answers it. Then it is your turn again.
   Free models have small quotas, so: a classmate never triggers another classmate, the teacher's
   answer to a classmate never triggers Ada, and quiet-time questions stop after a few per part. */

export type TeacherTurn = 'explain' | 'answer-you' | 'answer-student' | 'grade' | 'new-question' | 'simpler' | 'check';

export interface ClassShape {
  /** Number of AI classmates, 0 to 4. */
  seats: number;
  /** Ada speaks after the teacher. */
  firstSpeaks: boolean;
}

export type Next = { type: 'student'; seat: number } | { type: 'you' };

export function afterTeacher(turn: TeacherTurn, shape: ClassShape, verdict?: string): Next {
  if (!shape.seats || !shape.firstSpeaks) return { type: 'you' };
  if (turn === 'answer-student' || turn === 'check') return { type: 'you' };
  if (turn === 'grade' && verdict === 'not_yet') return { type: 'you' };   // let the learner try again first
  return { type: 'student', seat: 0 };
}

/** The classmate who asks when you have been quiet, or null when none should. */
export function quietAsker(seats: number, askedThisPart: number, maxPerPart: number): number | null {
  if (!seats || askedThisPart >= maxPerPart) return null;
  if (seats === 1) return 0;
  const others = seats - 1;               // desks 2..n take turns; Ada already spoke
  return 1 + (askedThisPart % others);
}

export type PauseReason = 'typing' | 'mic' | 'voice' | 'hidden' | 'busy';

/** While any of these hold, the quiet-time clock does not run. */
export function pauseReason(s: { typing: boolean; mic: boolean; voice: boolean; hidden: boolean; busy: boolean }): PauseReason | null {
  if (s.busy) return 'busy';
  if (s.typing) return 'typing';
  if (s.mic) return 'mic';
  if (s.voice) return 'voice';
  if (s.hidden) return 'hidden';
  return null;
}
