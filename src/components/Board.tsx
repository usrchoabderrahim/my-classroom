import { useState } from 'react';
import { LIMIT, openPdf, readPages } from '../lesson/material.ts';
import { VERDICTS, type Kind, type Level } from '../lesson/types.ts';
import { canListen } from '../speech/mic.ts';
import { canSpeak } from '../speech/voice.ts';
import { useStore } from '../useStore.ts';
import { Avatar } from './Avatar.tsx';
import { RichText } from './RichText.tsx';

export function Teacher() {
  const s = useStore();
  const { state } = s;
  const last = s.lastFrom('teacher');
  const thinking = state.busy?.who === 'teacher';
  const talking = state.speaking === 'teacher' || (!!last?.streaming && !!last.text);
  const model = state.answered.teacher ?? s.plannedModel('teacher');
  return (
    <div className={'teacher' + (talking || thinking ? ' on' : '')}>
      <button className="person" onClick={() => s.speak('teacher')} disabled={!canSpeak || !s.lesson()}
        aria-label="Hear the teacher" title={canSpeak ? 'Click to hear the teacher' : undefined}>
        <Avatar hair="teacher" shirt="var(--teacher)" talking={talking} size={132} />
      </button>
      <h3>Teacher</h3>
      {model && <p className="model">{model}</p>}
      {thinking && <p className="doing">{state.busy!.doing}…</p>}
    </div>
  );
}

export function Board() {
  const s = useStore();
  const l = s.lesson();
  return <div className="board" aria-label="Chalkboard">{l ? <LessonBoard /> : <StartForm />}</div>;
}

function LessonBoard() {
  const s = useStore();
  const { state } = s;
  const l = s.lesson()!, p = s.part()!;
  const [showFirst, setShowFirst] = useState(false);
  const teacherLines = p.log.filter(m => m.who === 'teacher');
  const latest = teacherLines[teacherLines.length - 1];
  const shown = showFirst ? teacherLines[0] : latest;
  const busy = !!state.busy;

  return (
    <>
      <header className="board-head">
        <p className="part-no">Part {l.part + 1} of {l.parts.length}{p.verdict && <span className={'verdict ' + p.verdict}>{VERDICTS[p.verdict]}</span>}</p>
        <h2 className="chalk">{p.title}</h2>
        {p.goal && <p className="goal">{p.goal}</p>}
      </header>
      {!p.say ? (
        <div className="board-empty">
          {state.busy?.who === 'teacher'
            ? <p className="chalk">The teacher {state.busy.doing}…</p>
            : <button className="primary" onClick={() => s.teach()} disabled={busy}>Teach this part</button>}
        </div>
      ) : (
        <>
          {shown && (
            <div className="writing">
              {shown.verdict && <p className={'verdict ' + shown.verdict}>{VERDICTS[shown.verdict]}</p>}
              <RichText text={shown.text || '…'} />
              {shown.note && <p className="note">{shown.note}</p>}
            </div>
          )}
          {p.check && (
            <div className="check">
              <h3 className="chalk">Your turn</h3>
              <p>{p.check}</p>
            </div>
          )}
          <div className="board-tools">
            {teacherLines.length > 1 && (
              <button className="link" onClick={() => setShowFirst(!showFirst)}>{showFirst ? 'Show the latest' : 'Show the first explanation'}</button>
            )}
            <button className="link" onClick={() => s.simpler()} disabled={busy}>Explain it more simply</button>
            <button className="link" onClick={() => s.newQuestionNow()} disabled={busy}>Give me another question</button>
            <RestartButton />
            {l.part < l.parts.length - 1 && <button className="link" onClick={() => s.goTo(l.part + 1)} disabled={busy}>Next part</button>}
          </div>
        </>
      )}
    </>
  );
}

function RestartButton() {
  const s = useStore();
  const [armed, setArmed] = useState(false);
  return (
    <button className="link" disabled={!!s.state.busy} onBlur={() => setArmed(false)}
      onClick={() => { if (armed) { setArmed(false); s.restartPart(); } else setArmed(true); }}>
      {armed ? 'Press again to clear this part' : 'Start this part over'}
    </button>
  );
}

const KINDS: Record<Kind, { tab: string; label: string; hint: string; chips: string[] }> = {
  topic: { tab: 'A topic', label: 'What do you want to learn?', hint: 'Anything. For example: binary search trees, the French Revolution, Python functions.', chips: ['RAG from zero', 'AI agents', 'Data structures', 'Python coding'] },
  material: { tab: 'A PDF or notes', label: 'What do you want from this material?', hint: 'For example: teach me chapter 2. You can leave this empty.', chips: [] },
  project: { tab: 'My project idea', label: 'Describe your project', hint: 'What should it do, who is it for, and what limits do you have (time, money, tools)?', chips: [] },
};

function StartForm() {
  const s = useStore();
  const { state } = s;
  const [kind, setKind] = useState<Kind>('topic');
  const [level, setLevel] = useState<Level>('new');
  const [material, setMaterial] = useState('');
  const [pdf, setPdf] = useState<Awaited<ReturnType<typeof openPdf>> | null>(null);
  const [range, setRange] = useState({ from: 1, to: 1 });
  const k = KINDS[kind];
  const listening = state.mic.on && state.mic.target === 'goal';
  const busy = !!state.busy;

  async function pickFile(f: File | undefined) {
    setPdf(null);
    if (!f) return;
    try {
      if (/\.pdf$/i.test(f.name)) {
        s.setStatus('Opening the PDF…');
        const doc = await openPdf(f);
        const r = { from: 1, to: Math.min(doc.numPages, 10) };
        setPdf(doc); setRange(r);
        await loadPages(doc, r.from, r.to);
      } else {
        setMaterial(await f.text());
        s.setStatus('Text read. Check it below.');
      }
    } catch { s.setStatus('That file could not be read. You can paste the text instead.', true); }
  }

  async function loadPages(doc = pdf, from = range.from, to = range.to) {
    if (!doc) return;
    from = Math.max(1, Math.min(doc.numPages, from)); to = Math.max(from, Math.min(doc.numPages, to));
    s.setStatus('Reading pages ' + from + ' to ' + to + '…');
    const r = await readPages(doc, from, to);
    setMaterial(r.text);
    setRange({ from, to: r.stoppedAt ? r.stoppedAt - 1 : to });
    s.setStatus(r.text ? 'Text read. Check it below.' + (r.stoppedAt ? ' Stopped before page ' + r.stoppedAt + ' to stay within 30,000 characters.' : '') + (r.empty ? ' Pages with no readable text: ' + r.empty + '.' : '')
      : 'No readable text on those pages. They may be scanned images.', !r.text);
  }

  function start() {
    s.stopListening();
    const goal = state.goal.trim(), text = material.trim();
    if (kind === 'material' && !text) return s.setStatus('Add a file or paste the text you want to study.', true);
    if (kind === 'material' && text.length > LIMIT) return s.setStatus('That is longer than 30,000 characters. Choose fewer pages or a shorter section.', true);
    if (kind !== 'material' && !goal) return s.setStatus(kind === 'project' ? 'Describe your project idea first.' : 'Write what you want to learn first.', true);
    void s.startLesson({ kind, goal, material: text, level }).then(() => { if (s.lesson()) { setMaterial(''); setPdf(null); } });
  }

  return (
    <form className="start" onSubmit={e => { e.preventDefault(); start(); }}>
      <div className="kinds" role="tablist" aria-label="Kind of lesson">
        {(Object.keys(KINDS) as Kind[]).map(id => (
          <button type="button" role="tab" key={id} aria-selected={kind === id} onClick={() => setKind(id)}>{KINDS[id].tab}</button>
        ))}
      </div>
      <label className="chalk big" htmlFor="goal">{k.label}</label>
      <div className="goal-row">
        <textarea id="goal" value={state.goal} maxLength={3000} placeholder={k.hint} onChange={e => s.setGoal(e.target.value)} rows={3} />
        {canListen && (
          <button type="button" className={'mic' + (listening ? ' live' : '')} onClick={() => s.toggleMic('goal')} aria-pressed={listening}
            aria-label={listening ? 'Stop the microphone' : 'Say your topic'}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        )}
      </div>
      {listening && <p className="hearing" aria-live="polite">{state.mic.partial ? 'Hearing: ' + state.mic.partial : 'Listening…'}</p>}
      {k.chips.length > 0 && (
        <div className="chips">{k.chips.map(c => <button type="button" key={c} onClick={() => s.setGoal(c)}>{c}</button>)}</div>
      )}
      {kind === 'material' && (
        <div className="material">
          <label htmlFor="file">Add a PDF or text file, or paste the text</label>
          <input id="file" type="file" accept=".pdf,.txt,.md,.markdown,.py,.js,.ts" onChange={e => void pickFile(e.target.files?.[0])} />
          {pdf && (
            <div className="pages">
              <span>{pdf.numPages} {pdf.numPages === 1 ? 'page' : 'pages'}.</span>
              <label>From page <input type="number" min={1} max={pdf.numPages} value={range.from} onChange={e => setRange({ ...range, from: +e.target.value })} /></label>
              <label>to <input type="number" min={1} max={pdf.numPages} value={range.to} onChange={e => setRange({ ...range, to: +e.target.value })} /></label>
              <button type="button" onClick={() => void loadPages()}>Read these pages</button>
            </div>
          )}
          <textarea aria-label="Study text" value={material} onChange={e => setMaterial(e.target.value)} rows={5} placeholder="The text to study appears here, or paste it." />
          <p className="small">{material.trim().length.toLocaleString()} of 30,000 characters. The text goes to the model provider you set up; the file itself stays here.</p>
        </div>
      )}
      <div className="start-row">
        <label>Your level
          <select value={level} onChange={e => setLevel(e.target.value as Level)}>
            <option value="new">New to it</option>
            <option value="basic">I know the basics</option>
            <option value="comfortable">Comfortable, I want depth</option>
          </select>
        </label>
        <button className="primary" type="submit" disabled={busy || !s.hasModels()}>{busy ? 'Planning the lesson…' : 'Start class'}</button>
      </div>
      {!s.hasModels() && state.roster && <p className="small">Add an NVIDIA or OpenRouter key in Settings to start.</p>}
    </form>
  );
}
