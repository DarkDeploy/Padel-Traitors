import { TRAITORS_POINTS, type DayRow } from '../leaderboard';

interface Props {
  rows: DayRow[];
  onClose: () => void;
}

export default function LeaderboardScreen({ rows, onClose }: Props) {
  const top = rows[0]?.total ?? 0;
  const leaders = top > 0 ? rows.filter((r) => r.total === top).map((r) => r.name) : [];

  return (
    <main className="screen board">
      <button className="corner-btn" aria-label="Close leaderboard" onClick={onClose}>
        ×
      </button>
      <div className="play-head">
        <p className="label">Today</p>
        <h1>{leaders.length > 0 ? `${leaders.join(' & ')} ${leaders.length > 1 ? 'lead' : 'leads'}` : 'Leaderboard'}</h1>
      </div>

      <section className="standings day" aria-label="Day leaderboard">
        <ol>
          {rows.map((row, rank) => (
            <li key={row.name}>
              <span className="muted">{rank + 1}</span>
              <span className="standing-name">
                {row.name}
                <span className="breakdown">
                  Traitors {row.traitors} · Americano {row.americano} · King {row.king}
                </span>
              </span>
              <span />
              <strong>{row.total}</strong>
            </li>
          ))}
        </ol>
      </section>

      <p className="muted small center play-actions">
        Traitors: {TRAITORS_POINTS.faithful} for a round won as Faithful, {TRAITORS_POINTS.traitor} as a Traitor.
        Americano: points scored. King of the Court: points for holding.
      </p>
    </main>
  );
}
