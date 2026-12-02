import { describe, expect, it } from 'vitest';
import { afterTeacher, pauseReason, quietAsker } from '../src/class/turns.ts';

const shape = { seats: 3, firstSpeaks: true };

describe('who speaks after the teacher', () => {
  it('Ada speaks right after an explanation, an answer to you, or a passed check', () => {
    expect(afterTeacher('explain', shape)).toEqual({ type: 'student', seat: 0 });
    expect(afterTeacher('answer-you', shape)).toEqual({ type: 'student', seat: 0 });
    expect(afterTeacher('grade', shape, 'got_it')).toEqual({ type: 'student', seat: 0 });
  });
  it('gives you the turn when you need to try again', () => {
    expect(afterTeacher('grade', shape, 'not_yet')).toEqual({ type: 'you' });
  });
  it('never chains classmates: the answer to a classmate goes back to you', () => {
    expect(afterTeacher('answer-student', shape)).toEqual({ type: 'you' });
  });
  it('respects the setting and an empty room', () => {
    expect(afterTeacher('explain', { seats: 3, firstSpeaks: false })).toEqual({ type: 'you' });
    expect(afterTeacher('explain', { seats: 0, firstSpeaks: true })).toEqual({ type: 'you' });
  });
});

describe('who asks when you are quiet', () => {
  it('rotates through the classmates after Ada', () => {
    expect(quietAsker(4, 0, 9)).toBe(1);
    expect(quietAsker(4, 1, 9)).toBe(2);
    expect(quietAsker(4, 2, 9)).toBe(3);
    expect(quietAsker(4, 3, 9)).toBe(1);
  });
  it('uses Ada when she is alone', () => {
    expect(quietAsker(1, 0, 2)).toBe(0);
  });
  it('stops at the limit per part', () => {
    expect(quietAsker(3, 2, 2)).toBeNull();
  });
});

describe('the quiet clock pauses', () => {
  const idle = { typing: false, mic: false, voice: false, hidden: false, busy: false };
  it('runs only when nothing is happening', () => {
    expect(pauseReason(idle)).toBeNull();
    expect(pauseReason({ ...idle, typing: true })).toBe('typing');
    expect(pauseReason({ ...idle, voice: true })).toBe('voice');
    expect(pauseReason({ ...idle, hidden: true })).toBe('hidden');
    expect(pauseReason({ ...idle, busy: true, typing: true })).toBe('busy');
  });
});
