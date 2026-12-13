import { useState } from 'react';
import OptionRow from './OptionRow';
import PlayerList from './PlayerList';
import { kingResumable } from '../game';
import type { Session } from '../types';
import BackLink from './BackLink';

interface Props {
  session: Session;
  onAdd: (name: string) => string | null;
  onRename: (id: string, name: string) => string | null;
  onRemove: (id: string) => void;
  onOptions: (options: { challengeTo?: number; holdPoints?: number }) => void;
  onStart: () => string | null;
  onHome: () => void;
  onReset: () => void;
}

const CHALLENGE_TO = [3, 5, 7];
const HOLD_POINTS = [1, 3, 5, 10];

export default function KingSetupScreen(props: Props) {
  const { session, onAdd, onRename, onRemove, onOptions, onStart, onHome, onReset } = props;
  const [error, setError] = useState<string | null>(null);
  // Only "Resume" when Start really will carry on: a changed player list means a new game.
  const resuming = kingResumable(session);
  const challengeTo = resuming ? session.king!.challengeTo : session.kingChallengeTo;
  const holdPoints = resuming ? session.king!.holdPoints : session.kingHoldPoints;

  return (
    <main className="screen setup">
      <BackLink label="Games" onClick={onHome} />
      <h1 className="brand">
        King of the <span>Court</span>
      </h1>

      <PlayerList players={session.players} onAdd={onAdd} onRename={onRename} onRemove={onRemove} onError={setError} />

      <OptionRow
        label="Points to win a challenge"
        choices={CHALLENGE_TO}
        value={challengeTo}
        disabled={resuming}
        onPick={(n) => onOptions({ challengeTo: n })}
      />
      <OptionRow
        label="Points for holding the court"
        choices={HOLD_POINTS}
        value={holdPoints}
        disabled={resuming}
        onPick={(n) => onOptions({ holdPoints: n })}
      />

      <div className="start">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button
          className="btn btn-primary btn-block"
          disabled={session.players.length < 4}
          onClick={() => setError(onStart())}
        >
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
