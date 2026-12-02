import { useEffect, useRef, useState } from 'react';
import { PERSONAS } from '../class/personas.ts';
import { VERDICTS, type Message } from '../lesson/types.ts';
import { useStore } from '../useStore.ts';
import { RichText } from './RichText.tsx';

const shirt = (m: Message) => m.who === 'teacher' ? 'var(--teacher)' : m.who === 'you' ? 'var(--you)' : PERSONAS[m.seat ?? 0]?.color ?? 'var(--ink)';
const who = (m: Message) => m.who === 'teacher' ? 'Teacher' : m.who === 'you' ? 'You' : m.name ?? 'Classmate';

export function Sidebar() {
  const s = useStore();
  return <aside className="side">{s.lesson() ? <LessonSide /> : <History />}</aside>;
}

function LessonSide() {
  const s = useStore();
  const l = s.lesson()!, p = s.part()!;
  const end = useRef<HTMLLIElement>(null);
  const last = p.log[p.log.length - 1];
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [p.log.length, last?.text.length]);
  const [copied, setCopied] = useState('');

  return (
    <>
      <section className="plan" aria-label="Lesson plan">
        <h2>{l.title}</h2>
        <ol>
          {l.parts.map((x, i) => (
            <li key={i}>
              <button onClick={() => s.goTo(i)} aria-current={i === l.part ? 'step' : undefined} disabled={!!s.state.busy}>
                <span className="n">{i + 1}</span>
                <span>{x.title}</span>
                {x.verdict === 'got_it' && <span className="done">Passed</span>}
              </button>
            </li>
          ))}
        </ol>
        <button className="link" onClick={() => {
          navigator.clipboard.writeText(s.notes()).then(() => setCopied('Copied. Paste them into any chat to keep practising.'), () => setCopied('Copying was blocked by the browser.'));
        }}>Copy lesson notes</button>
        {copied && <p className="small" role="status">{copied}</p>}
      </section>
      <section className="talk" aria-label="Conversation">
        <h2>Conversation</h2>
        <ol aria-live="polite">
          {p.log.map(m => (
            <li key={m.id} className={'line by-' + m.who} style={{ ['--shirt' as string]: shirt(m) }}>
              <p className="who">
                {who(m)}
                {m.verdict && <span className={'verdict ' + m.verdict}>{VERDICTS[m.verdict]}</span>}
                {m.who === 'student' && !m.streaming && <button className="link" onClick={() => s.checkClassmate(m)} disabled={!!s.state.busy}>Teacher, check this</button>}
              </p>
              <RichText text={m.text || '…'} />
              {m.check && <p className="checkline">Your turn: {m.check}</p>}
              {(m.model || m.note) && (
                <p className="meta">
                  {m.note ?? m.model}
                  {m.usage && (m.usage.prompt || m.usage.completion) ? ' · ' + m.usage.prompt.toLocaleString() + ' in, ' + m.usage.completion.toLocaleString() + ' out' : ''}
                </p>
              )}
            </li>
          ))}
          <li ref={end} aria-hidden="true" />
        </ol>
      </section>
    </>
  );
}

function History() {
  const s = useStore();
  const { lessons } = s.state;
  const file = useRef<HTMLInputElement>(null);

  function download() {
    const url = URL.createObjectURL(new Blob([s.exportAll()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'my-classroom-lessons.json'; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="history" aria-label="Your lessons">
      <h2>Your lessons</h2>
      {lessons.length ? (
        <ol>
          {lessons.map(l => {
            const passed = l.parts.filter(p => p.verdict === 'got_it').length;
            return (
              <li key={l.id}>
                <button className="open" onClick={() => s.open(l.id)}>
                  <span>{l.title}</span>
                  <span className="small">{passed} of {l.parts.length} parts passed</span>
                </button>
                <DeleteButton onConfirm={() => s.remove(l.id)} title={l.title} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="small">Lessons you start are kept in this browser and listed here.</p>
      )}
      <div className="row">
        <button className="link" onClick={download} disabled={!lessons.length}>Export lessons</button>
        <button className="link" onClick={() => file.current?.click()}>Import lessons</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => {
          const f = e.target.files?.[0];
          if (!f) return;
          try { s.setStatus('Imported ' + s.importAll(await f.text()) + ' lessons.'); }
          catch { s.setStatus('That file is not a lesson export.', true); }
          e.target.value = '';
        }} />
      </div>
    </section>
  );
}

function DeleteButton({ onConfirm, title }: { onConfirm: () => void; title: string }) {
  const [armed, setArmed] = useState(false);
  return (
    <button className="link danger" onBlur={() => setArmed(false)} aria-label={armed ? 'Press again to delete ' + title : 'Delete ' + title}
      onClick={() => { if (armed) onConfirm(); else setArmed(true); }}>
      {armed ? 'Delete?' : 'Delete'}
    </button>
  );
}
