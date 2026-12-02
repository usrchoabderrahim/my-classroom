import { useEffect, useRef } from 'react';
import { MAX_SEATS, PERSONAS } from '../class/personas.ts';
import type { Mode } from '../lesson/types.ts';
import { canListen } from '../speech/mic.ts';
import { canSpeak } from '../speech/voice.ts';
import { useStore } from '../useStore.ts';
import { Avatar } from './Avatar.tsx';

const PAUSED: Record<string, string> = {
  typing: 'waits while you write',
  mic: 'waits while you speak',
  voice: 'waits for the voice to finish',
  hidden: 'waits until you come back',
  busy: 'waits for the class',
};

function StudentDesk({ seat }: { seat: number }) {
  const s = useStore();
  const { state } = s;
  const persona = PERSONAS[seat];
  const last = s.lastFrom(seat);
  const thinking = state.busy?.who === seat;
  const talking = state.speaking === seat || (!!last?.streaming && !!last.text);
  const q = state.quiet?.seat === seat ? state.quiet : null;
  const inLesson = !!s.lesson();
  const model = state.answered.seats[seat] ?? s.plannedModel(seat);

  return (
    <li className={'desk' + (talking || thinking ? ' on' : '')} style={{ ['--shirt' as string]: persona.color }}>
      {inLesson && last && (last.text || thinking) && (
        <div className="bubble-wrap"><p className="bubble" aria-live="polite">{last.text || '…'}</p></div>
      )}
      <button className="person" onClick={() => s.speak(seat)} disabled={!canSpeak || !inLesson}
        aria-label={'Hear ' + persona.name + (last ? '' : ' (nothing said yet)')} title={canSpeak ? 'Click to hear ' + persona.name : undefined}>
        <Avatar hair={persona.hair} shirt={persona.color} talking={talking} />
      </button>
      <div className="top">
        <h3>{persona.name}</h3>
        <p className="role">{persona.role}</p>
        {model && <p className="model">{model}</p>}
        {thinking && <p className="doing">{persona.name} {state.busy!.doing}…</p>}
        {q && (
          <p className="quiet">
            {q.paused ? persona.name + ' ' + PAUSED[q.paused] : persona.name + ' asks in ' + Math.max(1, Math.ceil(q.leftMs / 1000)) + ' s'}
            {' '}<button className="link" onClick={() => s.askNow()} disabled={!!state.busy}>Ask now</button>
          </p>
        )}
        {inLesson && !q && !thinking && (
          <button className="link" onClick={() => s.callOn(seat)} disabled={!!state.busy || !s.part()?.say}>
            {seat === 0 ? 'Hear a remark' : 'Let ' + persona.name + ' ask'}
          </button>
        )}
      </div>
    </li>
  );
}

export function Classmates() {
  const s = useStore();
  const seats = s.state.settings.seats;
  return (
    <section className="classmates" aria-label="Classmates">
      <div className="count">
        <span id="count-label">Classmates</span>
        <div className="stepper" role="group" aria-labelledby="count-label">
          <button onClick={() => s.setSettings({ seats: seats - 1 })} disabled={seats <= 1} aria-label="One classmate fewer">−</button>
          <output aria-live="polite">{seats}</output>
          <button onClick={() => s.setSettings({ seats: seats + 1 })} disabled={seats >= MAX_SEATS} aria-label="One classmate more">+</button>
        </div>
      </div>
      <ol className="desks">
        {Array.from({ length: seats }, (_, i) => <StudentDesk key={i} seat={i} />)}
      </ol>
    </section>
  );
}

const MODES: Array<[Mode, string]> = [['answer', 'Answer the question'], ['ask', 'Ask the teacher']];

export function YourDesk() {
  const s = useStore();
  const { state } = s;
  const box = useRef<HTMLTextAreaElement>(null);
  const p = s.part();
  const mate = s.lastClassmate();
  const taught = !!p?.say;
  const talking = state.speaking === 'you';
  const listening = state.mic.on && state.mic.target === 'draft';
  const modes = mate ? [...MODES, ['reply', 'Reply to ' + mate.name] as [Mode, string]] : MODES;
  const mode = state.mode === 'reply' && !mate ? 'answer' : state.mode;

  useEffect(() => { if (state.mode === 'reply') box.current?.focus(); }, [state.mode]);

  const placeholder = mode === 'answer' ? 'Answer in your own words, or paste your code. A guess is fine.'
    : mode === 'ask' ? 'What do you want to ask the teacher?'
    : 'Answer ' + mate?.name + ', or correct them if they are wrong.';

  return (
    <section className="mine" aria-label="Your desk">
      <button className="person" onClick={() => s.speak('you')} disabled={!canSpeak} aria-label="Hear your last message">
        <Avatar hair="you" shirt="var(--you)" talking={talking} size={84} />
        <span className="you-name">You</span>
      </button>
      <div className="top">
        <div className="modes" role="radiogroup" aria-label="What you are writing">
          {modes.map(([k, label]) => (
            <button key={k} role="radio" aria-checked={mode === k} onClick={() => s.setMode(k)} disabled={!taught}>{label}</button>
          ))}
        </div>
        <textarea ref={box} value={state.draft} maxLength={12000} disabled={!taught}
          aria-label="Your message" placeholder={taught ? placeholder : 'The teacher is about to start.'}
          onChange={e => s.setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); s.send(); } }} />
        {listening && <p className="hearing" aria-live="polite">{state.mic.partial ? 'Hearing: ' + state.mic.partial : 'Listening…'}</p>}
        <div className="row">
          {canListen && (
            <button className={'mic' + (listening ? ' live' : '')} onClick={() => s.toggleMic('draft')} disabled={!taught}
              aria-pressed={listening} aria-label={listening ? 'Stop the microphone' : 'Speak instead of typing'}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          )}
          <span className="hint">Ctrl + Enter sends</span>
          <button className="primary" onClick={() => s.send()} disabled={!taught || !!state.busy || !state.draft.trim()}>Send</button>
        </div>
      </div>
    </section>
  );
}
