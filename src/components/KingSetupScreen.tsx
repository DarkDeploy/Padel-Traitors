import { useState } from 'react';
import PlayerList from './PlayerList';
import { kingInProgress } from '../game';
import type { Session } from '../types';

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
  const resuming = kingInProgress(session);
  const challengeTo = resuming ? session.king!.challengeTo : session.kingChallengeTo;
  const holdPoints = resuming ? session.king!.holdPoints : session.kingHoldPoints;

  const Option = (props: { label: string; choices: number[]; value: number; onPick: (n: number) => void }) => {
    const { label, choices, value, onPick } = props;
    return (
      <div className="traitors">
        <span>{label}</span>
        <div className="choice-row" role="group" aria-label={label}>
          {choices.map((n) => (
            <button
              key={n}
              className={`chip${value === n ? ' on' : ''}`}
              aria-pressed={value === n}
              disabled={resuming}
              onClick={() => onPick(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <main className="screen setup">
      <button className="corner-btn" aria-label="Back to modes" onClick={onHome}>
        ×
      </button>
      <h1 className="brand">
        King of the <span>Court</span>
      </h1>

      <PlayerList players={session.players} onAdd={onAdd} onRename={onRename} onRemove={onRemove} onError={setError} />

      <Option
        label="Challenge: first to"
        choices={CHALLENGE_TO}
        value={challengeTo}
        onPick={(n) => onOptions({ challengeTo: n })}
      />
      <Option
        label="Points per hold"
        choices={HOLD_POINTS}
        value={holdPoints}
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
          {resuming ? 'Resume game' : 'Start game'}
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
