import { useState } from 'react';
import OptionRow from './OptionRow';
import PlayerList from './PlayerList';
import { americanoInProgress, americanoResumable } from '../game';
import type { Session } from '../types';
import BackLink from './BackLink';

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
  // Only "Resume" when Start really will carry on: a changed player list means a new game.
  const resuming = americanoInProgress(session) && americanoResumable(session);
  const points = resuming ? session.americano!.pointsPerMatch : session.americanoPoints;

  return (
    <main className="screen setup">
      <BackLink label="Games" onClick={onHome} />
      <h1 className="brand">
        Padel <span>Americano</span>
      </h1>

      <PlayerList players={session.players} onAdd={onAdd} onRename={onRename} onRemove={onRemove} onError={setError} />

      <OptionRow label="Points per match" choices={POINTS} value={points} disabled={resuming} onPick={onPoints} />

      <div className="start">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary btn-block" disabled={session.players.length < 4} onClick={() => setError(onStart())}>
          {resuming ? 'Resume Game' : 'Start Game'}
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
