import type { Mode } from '../types';

interface Props {
  traitorsStatus: string | null;
  americanoStatus: string | null;
  onChoose: (mode: Mode) => void;
}

export default function HomeScreen({ traitorsStatus, americanoStatus, onChoose }: Props) {
  return (
    <main className="screen home">
      <h1 className="brand brand-home">Padel</h1>
      <p className="muted">Pick a game.</p>
      <div className="modes">
        <button className="mode mode-traitors" onClick={() => onChoose('traitors')}>
          <span className="mode-name">Traitors</span>
          <span className="mode-desc">Secret roles, hidden habits, one suspect.</span>
          {traitorsStatus && <span className="mode-status">{traitorsStatus}</span>}
        </button>
        <button className="mode mode-americano" onClick={() => onChoose('americano')}>
          <span className="mode-name">Americano</span>
          <span className="mode-desc">Rotating partners, every point counts.</span>
          {americanoStatus && <span className="mode-status">{americanoStatus}</span>}
        </button>
      </div>
    </main>
  );
}
