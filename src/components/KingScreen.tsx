import { kingStandings, position, type KingState, type Outcome } from '../king';

interface Props {
  state: KingState;
  nameOf: (id: string) => string;
  onRecord: (outcome: Outcome) => void;
  onUndo: () => void;
  onEnd: () => void;
  onExit: () => void;
}

export default function KingScreen({ state, nameOf, onRecord, onUndo, onEnd, onExit }: Props) {
  const p = position(state);
  const names = (ids: readonly string[]) => ids.map(nameOf);
  const table = kingStandings(state);
  const played = state.log.length > 0;

  return (
    <main className="screen americano">
      <button className="corner-btn" aria-label="Back to King of the Court setup" onClick={onExit}>
        ×
      </button>
      <div className="play-head">
        <p className="label">King of the Court</p>
        <h1>Challenge {state.log.length + 1}</h1>
      </div>

      <section className="match">
        <div>
          <p className="label">Kings</p>
          <p className="court-names">{names(p.kings).join(' + ')}</p>
        </div>
        <p className="versus label">vs</p>
        <div>
          <p className="label">Challengers</p>
          <p className="court-names">{names(p.challengers).join(' + ')}</p>
        </div>
        <p className="muted small">
          First to {state.challengeTo}. Challengers serve first.
          {p.waiting.length > 0 ? ` Next up: ${names(p.waiting).join(', ')}.` : ''}
        </p>
        <div className="row-actions">
          <button className="btn btn-primary" onClick={() => onRecord('held')}>
            Kings held
          </button>
          <button className="btn btn-traitor" onClick={() => onRecord('won')}>
            Challengers won
          </button>
        </div>
      </section>

      <section className="standings" aria-label="Standings">
        <ol>
          {table.map((row, rank) => (
            <li key={row.id}>
              <span className="muted">{rank + 1}</span>
              <span className="standing-name">{nameOf(row.id)}</span>
              <span />
              <strong>{row.points}</strong>
            </li>
          ))}
        </ol>
      </section>

      <div className="stack play-actions">
        <p className="muted small center">
          Kings score {state.holdPoints} {state.holdPoints === 1 ? 'point' : 'points'} each for holding the court.
        </p>
        {played && (
          <>
            <button className="btn btn-ghost btn-block" onClick={onEnd}>
              End game
            </button>
            <button className="btn-text" onClick={onUndo}>
              Undo last challenge
            </button>
          </>
        )}
      </div>
    </main>
  );
}
