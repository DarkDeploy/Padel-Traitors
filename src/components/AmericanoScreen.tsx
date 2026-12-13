import { useState } from 'react';
import { nextMatchIndex, schedule, standings, type AmericanoState } from '../americano';
import BackLink from './BackLink';

interface Props {
  state: AmericanoState;
  nameOf: (id: string) => string;
  onRecord: (pointsA: number) => void;
  onUndo: () => void;
  onFinish: () => void;
  onExit: () => void;
}

const SERVES: Record<number, string> = { 3: 'three', 4: 'four', 5: 'five', 6: 'six' };

/** A score with − and + either side. Defined once, so the buttons stay put while you tap them. */
function Score({ label, value, total, onChange }: { label: string; value: number; total: number; onChange: (n: number) => void }) {
  return (
    <div className="stepper">
      <button className="btn btn-round" aria-label={`Fewer points for ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-label={`Points for ${label}`}>{value}</output>
      <button className="btn btn-round" aria-label={`More points for ${label}`} disabled={value >= total} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

export default function AmericanoScreen({ state, nameOf, onRecord, onUndo, onFinish, onExit }: Props) {
  const matches = schedule(state.playerIds.length);
  const i = nextMatchIndex(state);
  const done = i === -1;
  const match = done ? null : matches[i];
  const total = state.pointsPerMatch;
  const [pointsA, setPointsA] = useState(Math.ceil(total / 2));
  const pointsB = total - pointsA;
  const names = (pair: readonly number[]) => pair.map((p) => nameOf(state.playerIds[p]));
  const table = standings(state);


  return (
    <main className="screen americano">
      <BackLink label="Setup" onClick={onExit} />
      <div className="play-head">
        <p className="label">Americano</p>
        <h1>{done ? 'Final standings' : `Match ${i + 1} of ${matches.length}`}</h1>
      </div>

      {match && (
        <section className="match">
          <div className="pair">
            <p className="pair-names">{names(match.a).join(' + ')}</p>
            <Score label={names(match.a).join(' and ')} value={pointsA} total={total} onChange={setPointsA} />
          </div>
          <p className="versus label">vs</p>
          <div className="pair">
            <p className="pair-names">{names(match.b).join(' + ')}</p>
            <Score label={names(match.b).join(' and ')} value={pointsB} total={total} onChange={(n) => setPointsA(total - n)} />
          </div>
          <p className="muted small center">
            Scores add up to {total}.{match.out.length > 0 ? ` Sitting out: ${names(match.out).join(', ')}.` : ''}
          </p>
          <button
            className="btn btn-primary btn-block"
            onClick={() => {
              onRecord(pointsA);
              setPointsA(Math.ceil(total / 2));
            }}
          >
            Save match
          </button>
        </section>
      )}

      <section className="standings" aria-label="Standings">
        <ol>
          {table.map((row, rank) => (
            <li key={row.id}>
              <span className="muted">{rank + 1}</span>
              <span className="standing-name">{nameOf(row.id)}</span>
              <span className="muted small">{row.played} played</span>
              <strong>{row.points}</strong>
            </li>
          ))}
        </ol>
      </section>

      <div className="stack play-actions">
        {done ? (
          <button className="btn btn-primary btn-block" onClick={onFinish}>
            Finish
          </button>
        ) : (
          <p className="muted small center">
            Play {total} points, rally scoring. Each player serves {SERVES[total / 4] ?? total / 4}.
          </p>
        )}
        {i !== 0 && (
          <button className="btn-text" onClick={onUndo}>
            Undo last match
          </button>
        )}
      </div>
    </main>
  );
}
