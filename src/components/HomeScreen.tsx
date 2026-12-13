import type { Mode } from '../types';

interface Props {
  traitorsStatus: string | null;
  americanoStatus: string | null;
  kingStatus: string | null;
  /** Shown once anything has been scored today. */
  onLeaderboard: (() => void) | null;
  /** Clears every game; offered once there is something to clear. */
  onReset: (() => void) | null;
  onChoose: (mode: Mode) => void;
}

export default function HomeScreen({ traitorsStatus, americanoStatus, kingStatus, onLeaderboard, onReset, onChoose }: Props) {
  return (
    <main className="screen home">
      <h1 className="brand brand-home">Padel</h1>
      <p className="muted">Pick a game.</p>
      <div className="modes">
        <button className="mode mode-traitors" onClick={() => onChoose('traitors')}>
          <span className="mode-name">Traitors</span>
          <span className="mode-desc">Secret roles, one suspect.</span>
          {traitorsStatus && <span className="mode-status">{traitorsStatus}</span>}
        </button>
        <button className="mode mode-americano" onClick={() => onChoose('americano')}>
          <span className="mode-name">Americano</span>
          <span className="mode-desc">Rotating partners, every point counts.</span>
          {americanoStatus && <span className="mode-status">{americanoStatus}</span>}
        </button>
        <button className="mode mode-king" onClick={() => onChoose('king')}>
          <span className="mode-name">King of the Court</span>
          <span className="mode-desc">Hold the court to score.</span>
          {kingStatus && <span className="mode-status">{kingStatus}</span>}
        </button>
      </div>
      {onLeaderboard && (
        <button className="btn btn-ghost btn-block board-btn" onClick={onLeaderboard}>
          Leaderboard
        </button>
      )}
      {onReset && (
        <footer className="footnote">
          <button className="btn-text" onClick={onReset}>
            Reset all games
          </button>
        </footer>
      )}
    </main>
  );
}
