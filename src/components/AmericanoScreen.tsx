import { useState } from 'react';
import { nextMatchIndex, schedule, standings, type AmericanoState } from '../americano';

interface Props {
  state: AmericanoState;
  nameOf: (id: string) => string;
  onRecord: (pointsA: number) => void;
  onUndo: () => void;
  onFinish: () => void;
  onExit: () => void;
}

export default function AmericanoScreen({ state, nameOf, onRecord, onUndo, onFinish, onExit }: Props) {
  const matches = schedule(state.playerIds.length);
  const i = nextMatchIndex(state);
  const done = i === -1;
  const match = done ? null : matches[i];
  const total = state.pointsPerMatch;
  const [pointsA, setPointsA] = useState(Math.ceil(total / 2));
  const names = (pair: readonly number[]) => pair.map((p) => nameOf(state.playerIds[p]));
  const table = standings(state);

  return (
    <main className="screen americano">
      <button className="corner-btn" aria-label="Back to setup" onClick={onExit}>
        ×
      </button>
      <div className="play-head">
        <p className="label">Americano</p>
        <h1>{done ? 'Final standings' : `Match ${i + 1} of ${matches.length}`}</h1>
      </div>

      {match && (
        <section className="match">
          <div className="pair">
            <p className="pair-names">{names(match.a).join(' + ')}</p>
            <div className="stepper">
              <button className="btn btn-round" aria-label="Fewer points" disabled={pointsA <= 0} onClick={() => setPointsA(pointsA - 1)}>
                −
              </button>
              <output aria-label="Points for first pair">{pointsA}</output>
              <button className="btn btn-round" aria-label="More points" disabled={pointsA >= total} onClick={() => setPointsA(pointsA + 1)}>
                +
              </button>
            </div>
          </div>
          <p className="versus label">vs</p>
          <div className="pair">
            <p className="pair-names">{names(match.b).join(' + ')}</p>
            <output className="pair-rest" aria-label="Points for second pair">
              {total - pointsA}
            </output>
          </div>
          {match.out.length > 0 && <p className="muted small center">Sitting out: {names(match.out).join(', ')}</p>}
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
          <p className="muted small center">First to {total}, rally scoring. Each player serves four.</p>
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
