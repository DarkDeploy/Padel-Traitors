/**
 * Accidental double taps. When a tap changes what is on screen, the second half
 * of a double tap lands on whatever has just appeared under the finger: the
 * "Reset" confirmation, the next match's "Save match", a "Who won?" answer.
 * So for a moment after the screen changes, taps are ignored.
 */
let guardMs = 350;
let armedAt = Number.NEGATIVE_INFINITY;

/** Tests of other things switch the guard off (0) so they can tap as fast as they like. */
export function setTapGuardMs(ms: number) {
  guardMs = ms;
  armedAt = Number.NEGATIVE_INFINITY;
}

/** Call when what is under the finger has just changed. */
export function armTapGuard() {
  armedAt = performance.now();
}

export function tapsBlocked(): boolean {
  const elapsed = performance.now() - armedAt;
  return elapsed >= 0 && elapsed < guardMs;
}

/** Swallows finger and mouse taps while the guard is up. Returns the clean-up. */
export function installTapGuard(): () => void {
  const swallow = (e: MouseEvent) => {
    // detail is 0 for "clicks" made by the keyboard (Enter in the name box, Space on a button).
    if (e.detail > 0 && tapsBlocked()) {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  document.addEventListener('click', swallow, true);
  return () => document.removeEventListener('click', swallow, true);
}
