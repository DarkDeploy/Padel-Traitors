import { useState } from 'react';
import PlayerList from './PlayerList';
import { americanoInProgress } from '../game';
import type { Session } from '../types';

interface Props {
  session: Session;
  onAdd: (name: string) => string | null;
  onRename: (id: string, name: string) => string | null;
  onRemove: (id: string) => void;
  onPoints: (n: number) => void;
  onStart: () => string | null;
  onHome: () => void;
  onReset: () => void;
}

const POINTS = [12, 16, 20, 24];

export default function AmericanoSetupScreen(props: Props) {
  const { session, onAdd, onRename, onRemove, onPoints, onStart, onHome, onReset } = props;
  const [error, setError] = useState<string | null>(null);
  const resuming = americanoInProgress(session);
  const points = session.americano?.pointsPerMatch ?? session.americanoPoints;

  return (
    <main className="screen setup">
      <button className="corner-btn" aria-label="Back to modes" onClick={onHome}>
        ×
      </button>
      <h1 className="brand">
        Padel <span>Americano</span>
      </h1>

      <PlayerList players={session.players} onAdd={onAdd} onRename={onRename} onRemove={onRemove} onError={setError} />

      <div className="traitors">
        <span>Points per match</span>
        <div className="choice-row" role="group" aria-label="Points per match">
          {POINTS.map((n) => (
            <button
              key={n}
              className={`chip${points === n ? ' on' : ''}`}
              aria-pressed={points === n}
              disabled={resuming}
              onClick={() => onPoints(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="start">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-block" disabled={session.players.length < 4} onClick={() => setError(onStart())}>
          {resuming ? 'Resume Americano' : 'Start Americano'}
        </button>
      </div>

      <footer className="footnote">
        <button className="btn-text" onClick={onReset}>
          Reset
        </button>
      </footer>
    </main>
  );
}
