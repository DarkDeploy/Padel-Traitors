import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  /** The secret content, shown only while the button is held down. */
  children: ReactNode;
  /** Called the first time the card has been shown and put away. */
  onViewed: () => void;
  /** Delay before holding works, so a stray tap from the previous player can't flash the card. */
  delayMs: number;
}

export default function HoldToView({ children, onViewed, delayMs }: Props) {
  const [ready, setReady] = useState(delayMs <= 0);
  const [holding, setHolding] = useState(false);
  const pointerId = useRef<number | null>(null);
  const fitted = useRef<HTMLDivElement>(null);

  // The card can't be scrolled while a finger is holding the screen, so if it is
  // taller than the phone it is shrunk to fit rather than cut off.
  useLayoutEffect(() => {
    const el = fitted.current;
    if (!holding || !el) return;
    const fit = () => {
      el.style.transform = '';
      const overlay = el.parentElement!;
      const style = getComputedStyle(overlay);
      const room = overlay.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const scale = Math.min(1, room / el.offsetHeight);
      el.style.transform = scale < 1 ? `scale(${scale})` : '';
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [holding]);

  useEffect(() => {
    if (delayMs <= 0) return;
    const timer = window.setTimeout(() => setReady(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  // While holding, the finger may wander anywhere on the screen: only lifting it
  // (or the app losing focus) hides the card. Scroll gestures are blocked so the
  // browser never cancels the touch.
  useEffect(() => {
    if (!holding) return;
    const hide = () => {
      setHolding(false);
      onViewed();
    };
    const release = (e: PointerEvent) => {
      if (pointerId.current === null || e.pointerId === pointerId.current) hide();
    };
    const block = (e: TouchEvent) => e.preventDefault();
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    document.addEventListener('touchmove', block, { passive: false });
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
      document.removeEventListener('touchmove', block);
    };
  }, [holding, onViewed]);

  function start(id: number | null) {
    if (!ready) return;
    pointerId.current = id;
    setHolding(true);
    navigator.vibrate?.(15);
  }

  return (
    <>
      <button
        className="hold-btn"
        disabled={!ready}
        aria-pressed={holding}
        onPointerDown={(e) => {
          e.preventDefault();
          start(e.pointerId);
        }}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            start(null);
          }
        }}
        onKeyUp={() => {
          if (holding) {
            setHolding(false);
            onViewed();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="hold-ring" aria-hidden="true" />
        <span className="hold-label">Hold to view</span>
      </button>

      {holding &&
        // Rendered at the page root: inside the animated screen, "fixed" would mean
        // fixed to that screen, which can be taller than the phone.
        createPortal(
          <div className="hold-overlay" role="dialog" aria-label="Your role">
            <div className="hold-fit" ref={fitted}>
              {children}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
