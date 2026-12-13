import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { armTapGuard } from '../tapGuard';
import { createPortal } from 'react-dom';

interface Props {
  labelledBy: string;
  role?: 'dialog' | 'alertdialog';
  className?: string;
  children: ReactNode;
  onClose: () => void;
}

const FLICK_WINDOW_MS = 100;

/** iOS-style bottom sheet: dismiss on Escape, tap outside, a long drag or a quick flick. */
export default function Sheet({ labelledBy, role = 'dialog', className, children, onClose }: Props) {
  const sheet = useRef<HTMLDivElement>(null);
  const [dragY, setDragY] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'dragging' | 'settling' | 'closing'>('idle');
  // A sheet taller than the phone scrolls inside itself; then only the handle drags it.
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const measure = () => setScrollable(el.scrollHeight > el.clientHeight + 1);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  // A sheet appears under the finger that opened it, and uncovers buttons when it
  // goes: either way a double tap must not press what it did not mean to.
  const sliding = useRef(false);
  useLayoutEffect(() => {
    armTapGuard();
    return () => {
      // Whisked away without sliding out: what was underneath is suddenly exposed.
      if (!sliding.current) armTapGuard();
    };
  }, []);
  const drag = useRef<{ id: number; startY: number; samples: { y: number; t: number }[] } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  // Lock the page behind the sheet so it can't scroll (iOS needs position: fixed, not just overflow).
  useEffect(() => {
    const { style } = document.body;
    const scrollY = window.scrollY;
    const previous = { position: style.position, top: style.top, width: style.width, overflow: style.overflow };
    style.position = 'fixed';
    style.top = `-${scrollY}px`;
    style.width = '100%';
    style.overflow = 'hidden';
    return () => {
      style.position = previous.position;
      style.top = previous.top;
      style.width = previous.width;
      style.overflow = previous.overflow;
      window.scrollTo(0, scrollY);
    };
  }, []);

  /** Slide out, then unmount. */
  function dismiss() {
    if (phase === 'closing') return;
    sliding.current = true;
    armTapGuard();
    setPhase('closing');
    setDragY(sheet.current?.offsetHeight ?? window.innerHeight);
    window.setTimeout(onClose, 260);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (phase === 'closing') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Buttons, inputs and scrollable lists keep their own gestures.
    if (target.closest('button, input, a, .history')) return;
    if (scrollable && !target.closest('.sheet-handle')) return;
    drag.current = { id: e.pointerId, startY: e.clientY, samples: [{ y: e.clientY, t: e.timeStamp }] };
    setPhase('dragging');
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    d.samples.push({ y: e.clientY, t: e.timeStamp });
    const dy = e.clientY - d.startY;
    // Follow the finger downwards; resist upwards like iOS rubber-banding.
    setDragY(dy >= 0 ? dy : dy / 6);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const dy = e.clientY - d.startY;
    const height = sheet.current?.offsetHeight ?? 400;
    // Speed over the last tenth of a second before lifting. A finger that drags,
    // pauses and then lifts has no recent movement, so it is not a flick.
    const recent = d.samples.find((s) => e.timeStamp - s.t <= FLICK_WINDOW_MS);
    const velocity = recent ? (e.clientY - recent.y) / Math.max(1, e.timeStamp - recent.t) : 0;
    const flick = velocity > 0.5; // px per ms
    if (dy > height * 0.45 || (flick && dy > 40)) {
      dismiss();
      return;
    }
    setPhase('settling');
    setDragY(0);
  }

  const transform = dragY ? `translateY(${dragY}px)` : undefined;

  // Rendered at the page root so it is fixed to the phone's screen, not to the
  // (possibly taller, scrolled) app screen that opened it.
  return createPortal(
    <div className={`backdrop${phase === 'closing' ? ' closing' : ''}`} onClick={dismiss}>
      <div
        ref={sheet}
        className={`dialog ${phase}${scrollable ? ' scrollable' : ''}${className ? ` ${className}` : ''}`}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        style={transform ? { transform } : undefined}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="sheet-handle">
          <span aria-hidden="true" />
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
