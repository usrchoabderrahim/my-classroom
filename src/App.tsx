import { useState } from 'react';
import { Board, Teacher } from './components/Board.tsx';
import { Classmates, YourDesk } from './components/Desk.tsx';
import { Settings } from './components/Settings.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { canSpeak } from './speech/voice.ts';
import { useStore } from './useStore.ts';

export function App() {
  const s = useStore();
  const { state } = s;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const l = s.lesson();
  const noKeys = state.roster && !state.roster.teacher.length;

  return (
    <div className="app">
      <a className="skip" href="#room">Skip to the classroom</a>
      <header className="bar">
        <button className="mark" onClick={() => s.home()} aria-label="My Classroom, back to all lessons">My Classroom</button>
        {l && <p className="where">{l.title}</p>}
        <div className="bar-tools">
          {canSpeak && (
            <label className="toggle">
              <input type="checkbox" checked={state.settings.readAloud} onChange={e => s.setSettings({ readAloud: e.target.checked })} />
              Read aloud
            </label>
          )}
          <button onClick={() => setSettingsOpen(true)}>Settings{noKeys ? ': add a key' : ''}</button>
          {l && <button onClick={() => s.home()}>All lessons</button>}
        </div>
      </header>

      {state.rosterError && <p className="banner error" role="alert">{state.rosterError}</p>}
      {!state.rosterError && noKeys && (
        <p className="banner">No models yet. <button className="link" onClick={() => setSettingsOpen(true)}>Add a free NVIDIA or OpenRouter key</button> to open the class.</p>
      )}

      <main id="room" className="room">
        <div className="front">
          <Teacher />
          <Board />
        </div>
        <Classmates />
        {l && <YourDesk />}
        <div className="status-row">
          {state.busy && <button onClick={() => s.stop()}>Stop</button>}
          <p className={'status' + (state.status?.error ? ' error' : '')} role="status">{state.status?.text}</p>
        </div>
      </main>

      <Sidebar />
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
