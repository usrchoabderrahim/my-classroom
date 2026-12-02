import { useEffect, useRef, useState } from 'react';
import { refreshModels, saveKey, type Roster } from '../api.ts';
import { PERSONAS } from '../class/personas.ts';
import { useStore } from '../useStore.ts';

const LINKS: Record<string, { url: string; hint: string }> = {
  nvidia: { url: 'https://build.nvidia.com', hint: 'Starts with nvapi-' },
  openrouter: { url: 'https://openrouter.ai/settings/keys', hint: 'Starts with sk-or-' },
};

function KeyRow({ p }: { p: Roster['providers'][number] }) {
  const s = useStore();
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  async function store(key: string | null) {
    setSaving(true); setMsg(null);
    try {
      await saveKey(p.id, key);
      setValue('');
      await s.loadRoster();
      setMsg({ text: key ? 'Saved. The model lists were refreshed.' : 'Removed.' });
    } catch (e) { setMsg({ text: (e as Error).message, error: true }); }
    setSaving(false);
  }

  return (
    <li className="key">
      <div>
        <h4>{p.name}</h4>
        <p className="small">
          {p.configured ? 'Key in use: ' + p.masked + (p.source === 'env' ? ' (from .env)' : ' (saved here)') : 'No key yet. '}
          {!p.configured && <a href={LINKS[p.id].url} target="_blank" rel="noreferrer">Get a free key</a>}
        </p>
      </div>
      <form onSubmit={e => { e.preventDefault(); if (value.trim()) void store(value.trim()); }}>
        <input type="password" autoComplete="off" spellCheck={false} value={value} onChange={e => setValue(e.target.value)}
          placeholder={LINKS[p.id].hint} aria-label={p.name + ' API key'} />
        <button type="submit" disabled={saving || !value.trim()}>Save key</button>
        {p.source === 'app' && <button type="button" className="link danger" onClick={() => void store(null)} disabled={saving}>Remove</button>}
      </form>
      {msg && <p className={'small' + (msg.error ? ' error' : '')} role="status">{msg.text}</p>}
    </li>
  );
}

export function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore();
  const { state } = s;
  const dlg = useRef<HTMLDialogElement>(null);
  const r = state.roster;
  const set = state.settings;
  const l = s.lesson();

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); void s.loadRoster(); }
    if (!open && d.open) d.close();
  }, [open, s]);

  return (
    <dialog ref={dlg} className="settings" onClose={onClose} aria-labelledby="settings-title">
      <header>
        <h2 id="settings-title">Settings</h2>
        <button className="link" onClick={onClose}>Close</button>
      </header>

      <section>
        <h3>API keys</h3>
        <p className="small">One key is enough. Keys stay on this computer: the local server keeps them in <code>data/keys.json</code> or reads them from <code>.env</code>. This page only sees the first and last letters.</p>
        {state.rosterError && <p className="small error">{state.rosterError}</p>}
        {r?.mock && <p className="small">The server runs with practice models (<code>npm run dev:mock</code>). Their answers are canned.</p>}
        <ul className="keys">{r?.providers.map(p => <KeyRow key={p.id} p={p} />)}</ul>
      </section>

      <section>
        <h3>Models in the room</h3>
        <p className="small">The strongest free model teaches; lighter ones sit at the desks. When a model hits a limit or is down, the next one in its list takes over and the failed one rests.</p>
        {r && r.teacher.length ? (
          <table>
            <thead><tr><th>Seat</th><th>Tries first</th><th>Then</th></tr></thead>
            <tbody>
              <tr><td>Teacher</td><Chain list={r.teacher} /></tr>
              {Array.from({ length: set.seats }, (_, i) => <tr key={i}><td>{PERSONAS[i].name}</td><Chain list={r.seats[i] ?? []} /></tr>)}
            </tbody>
          </table>
        ) : <p className="small">No models yet. Add a key above.</p>}
        {r?.errors.map(e => <p key={e.provider} className="small error">Could not list {e.provider} models: {e.message}</p>)}
        <button onClick={() => void refreshModels().then(() => s.loadRoster())}>Check the model lists again</button>
      </section>

      <section>
        <h3>Class</h3>
        <label className="check-row"><input type="checkbox" checked={set.firstSpeaks} onChange={e => s.setSettings({ firstSpeaks: e.target.checked })} /> Ada speaks right after the teacher</label>
        <label className="check-row">Another classmate asks when you are quiet for
          <select value={set.quietSeconds} onChange={e => s.setSettings({ quietSeconds: +e.target.value })}>
            <option value={0}>never</option><option value={30}>30 seconds</option><option value={60}>1 minute</option><option value={90}>90 seconds</option><option value={120}>2 minutes</option>
          </select>
        </label>
        <label className="check-row">At most
          <select value={set.quietMax} onChange={e => s.setSettings({ quietMax: +e.target.value })}>
            <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
          </select>
          such questions per part, to save your free quota
        </label>
        <label className="check-row"><input type="checkbox" checked={set.readAloud} onChange={e => s.setSettings({ readAloud: e.target.checked })} /> Read every new message aloud (otherwise click a person to hear them)</label>
      </section>

      <section>
        <h3>Tokens used</h3>
        <p className="small">Counted by the providers. Free models cost nothing, but each has a daily limit.</p>
        <p>This visit: {state.visit.requests} requests, {state.visit.prompt.toLocaleString()} tokens in, {state.visit.completion.toLocaleString()} out.</p>
        {l && <p>This lesson: {l.usage.requests} requests, {l.usage.prompt.toLocaleString()} tokens in, {l.usage.completion.toLocaleString()} out.</p>}
      </section>
    </dialog>
  );
}

function Chain({ list }: { list: Roster['teacher'] }) {
  const ready = list.filter(m => !m.resting);
  const resting = list.filter(m => m.resting);
  return (
    <>
      <td>{ready[0]?.label ?? 'none ready'} {ready[0] && <span className="small">({ready[0].provider})</span>}</td>
      <td className="small">
        {ready.slice(1, 4).map(m => m.label).join(', ')}{ready.length > 4 ? ' and ' + (ready.length - 4) + ' more' : ''}
        {resting.length > 0 && <> · resting: {resting.map(m => m.label + ' ' + m.resting + ' s').join(', ')}</>}
      </td>
    </>
  );
}
