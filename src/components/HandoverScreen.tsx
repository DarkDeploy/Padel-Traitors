import type { ReactNode } from 'react';
import HoldToView from './HoldToView';
import BackLink from './BackLink';

interface Props {
  name: string;
  /** e.g. "2 / 5" while dealing; omitted when re-checking a role. */
  progress?: string;
  viewed: boolean;
  doneLabel: string;
  delayMs: number;
  card: ReactNode;
  onViewed: () => void;
  onDone: () => void;
  /** Label for the top-left way back (to setup, or out of a re-check). */
  cornerLabel: string;
  onCorner: () => void;
}

export default function HandoverScreen(props: Props) {
  const { name, progress, viewed, doneLabel, delayMs, card, onViewed, onDone } = props;

  return (
    <main className="screen screen-center handover">
      <BackLink label={props.cornerLabel} onClick={props.onCorner} />

      <div className="handover-top">
        <p className="muted">Pass the phone to</p>
        <h1 className="handover-name">{name}</h1>
      </div>

      <HoldToView delayMs={delayMs} onViewed={onViewed}>
        {card}
      </HoldToView>

      <div className="handover-bottom">
        {viewed && (
          <button className="btn btn-primary btn-block" onClick={onDone}>
            {doneLabel}
          </button>
        )}
        {progress && <p className="progress center">{progress}</p>}
      </div>
    </main>
  );
}
