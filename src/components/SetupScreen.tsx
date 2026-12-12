import { useState } from 'react';
import HistorySheet from './HistorySheet';
import HowToPlay from './HowToPlay';
import PlayerList from './PlayerList';
import { configError } from '../game';
import type { Session } from '../types';

interface Props {
  session: Session;
  onAdd: (name: string) => string | null;
  onRename: (id: string, name: string) => string | null;
  onRemove: (id: string) => void;
  onTraitorCount: (n: number) => void;
  onStart: () => string | null;
  onHome: () => void;
  onReset: () => void;
  scores: { faithful: number; traitors: number };
}

export default function SetupScreen(props: Props) {
  const { session, onAdd, onRename, onRemove, onTraitorCount, onStart, onHome, onReset, scores } = props;
  const [error, setError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const count = session.players.length;
  const maxTraitors = Math.max(1, count - 1);
  // Config problems (too few players, no Faithful) just disable Start; the UI makes them obvious.
  const problem = configError(session);

  return (
    <main className="screen setup">
      <button className="corner-btn" aria-label="Back to modes" onClick={onHome}>
        ×
      </button>
      <h1 className="brand">
        Padel <span>Traitors</span>
      </h1>

      <PlayerList players={session.players} onAdd={onAdd} onRename={onRename} onRemove={onRemove} onError={setError} />

      <div className="traitors">
        <span>Traitors</span>
        <div className="stepper">
          <button
            className="btn btn-round"
            aria-label="Fewer Traitors"
            disabled={session.traitorCount <= 1}
            onClick={() => onTraitorCount(Math.min(session.traitorCount - 1, maxTraitors))}
          >
            −
          </button>
          <output aria-live="polite" aria-label="Number of Traitors">
            {session.traitorCount}
          </output>
          <button
            className="btn btn-round"
            aria-label="More Traitors"
            disabled={session.traitorCount >= maxTraitors}
            onClick={() => onTraitorCount(session.traitorCount + 1)}
          >
            +
          </button>
        </div>
      </div>

      <div className="start">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-block" disabled={problem !== null} onClick={() => setError(onStart())}>
          {session.completedRounds > 0 ? 'Start Next Game' : 'Start Game'}
        </button>
      </div>

      <footer className="footnote">
        <button className="btn-text" onClick={() => setShowHelp(true)}>
          How it works
        </button>
        {session.rounds.length > 0 && (
          <>
            {' · '}
            <button className="btn-text" onClick={() => setShowHistory(true)}>
              Scores
            </button>
          </>
        )}
        {' · '}
        <button className="btn-text" onClick={onReset}>
          Reset
        </button>
      </footer>
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} />}
      {showHistory && <HistorySheet rounds={session.rounds} scores={scores} onClose={() => setShowHistory(false)} />}
    </main>
  );
}
