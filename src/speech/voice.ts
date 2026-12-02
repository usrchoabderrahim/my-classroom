/* Voices come from the browser's own speech engine (speechSynthesis). It is free, works offline
   with the system voices, and uses no tokens. Each person in the room gets a different voice,
   pitch and speed so you can tell them apart with your eyes closed. */

export type Speaker = 'teacher' | 'you' | number;

interface Profile { pitch: number; rate: number }
const PROFILES: Record<string, Profile> = {
  teacher: { pitch: 0.95, rate: 1 },
  you: { pitch: 1, rate: 1.05 },
  0: { pitch: 1.15, rate: 1.06 },
  1: { pitch: 1.3, rate: 0.98 },
  2: { pitch: 0.8, rate: 0.97 },
  3: { pitch: 1.05, rate: 1.1 },
};

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
export const canSpeak = !!synth;

let voices: SpeechSynthesisVoice[] = [];
const quality = (v: SpeechSynthesisVoice) => (/natural|neural|google|premium|enhanced/i.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1);
function loadVoices() {
  if (!synth) return;
  const all = synth.getVoices();
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
  const mine = all.filter(v => v.lang.toLowerCase().startsWith(lang));
  const english = all.filter(v => v.lang.toLowerCase().startsWith('en'));
  const pool = mine.length >= 2 ? mine : english.length ? english : all;
  // Natural-sounding voices first; they are the ones a person would pick.
  voices = [...pool].sort((a, b) => quality(b) - quality(a));
}
if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

function voiceFor(who: Speaker): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined;
  const order: Speaker[] = ['teacher', 0, 1, 2, 3, 'you'];
  const i = Math.max(order.indexOf(who), 0);
  return voices[i % voices.length];
}

/** Code is not read aloud character by character; it is shown on the board instead. */
export function spoken(text: string) {
  return text
    .replace(/```[\s\S]*?(```|$)/g, ' (code on the board) ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);
}

type Listener = (who: Speaker | null) => void;
const listeners = new Set<Listener>();
let current: Speaker | null = null;
const set = (who: Speaker | null) => { current = who; listeners.forEach(l => l(who)); };

export const voice = {
  speaking: () => current,
  onChange(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },

  /** Stops whatever is playing, then reads this text in this person's voice. */
  say(who: Speaker, text: string) {
    if (!synth) return;
    synth.cancel();
    const line = spoken(text);
    if (!line) return;
    const u = new SpeechSynthesisUtterance(line);
    const p = PROFILES[String(who)] ?? PROFILES.you;
    u.pitch = p.pitch;
    u.rate = p.rate;
    const v = voiceFor(who);
    if (v) { u.voice = v; u.lang = v.lang; }
    u.onstart = () => set(who);
    u.onend = u.onerror = () => { if (current === who) set(null); };
    synth.speak(u);
    set(who);
  },

  stop() {
    synth?.cancel();
    set(null);
  },
};
