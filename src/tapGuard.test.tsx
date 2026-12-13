import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import * as game from './game';
import { loadSession, saveSession } from './storage';
import { setTapGuardMs } from './tapGuard';
import type { Session } from './types';

/**
 * An accidental double tap: the first tap changes the screen, and the second
 * lands a moment later on whatever is now under the finger. None of these may
 * do anything on the second tap.
 */

const SEVEN = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'];

function sessionWith(mode: 'traitors' | 'americano' | 'king'): Session {
  let s = game.chooseMode(game.createSession(), mode);
  for (const name of SEVEN) s = game.addPlayer(s, name).session!;
  return s;
}
function revealed(): Session {
  let s = game.startRound(sessionWith('traitors')).session!;
  while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
  return game.revealRound(s);
}
const saved = () => {
  const loaded = loadSession();
  if (loaded.status !== 'ok') throw new Error('nothing saved');
  return loaded.session;
};

/** A finger tap: unlike a keyboard "click", it carries a tap count. */
const tap = (el: Element) => fireEvent.click(el, { detail: 1 });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

function open(session: Session) {
  saveSession(session);
  render(<App passDelayMs={0} />);
  wait(1000); // the screen has been up for a while before anyone taps
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
  setTapGuardMs(300);
});
afterEach(() => {
  setTapGuardMs(0);
  vi.useRealTimers();
});

describe('accidental double taps', () => {
  it('cannot confirm "Reset all games"', () => {
    const s = game.goHome(game.returnToSetup(game.setWinner(revealed(), 'faithful')));
    open(s);
    tap(button('Reset all games'));
    wait(120);
    const confirm = () => screen.getAllByRole('button', { name: /^Reset/ }).pop()!;
    tap(confirm()); // the confirm button has slid in under the finger
    expect(saved().rounds).toHaveLength(1);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    // A deliberate tap a moment later still works.
    wait(300);
    tap(confirm());
    expect(saved().rounds).toHaveLength(0);
  });

  it.each([
    ['traitors', () => game.returnToSetup(game.setWinner(revealed(), 'faithful')), (s: Session) => s.rounds.length],
    ['americano', () => game.returnToSetup(game.recordMatch(game.startAmericano(sessionWith('americano')).session!, 9)), (s: Session) => (s.americano ? 1 : 0)],
    ['king', () => game.returnToSetup(game.recordChallenge(game.startKing(sessionWith('king')).session!, 'held')), (s: Session) => (s.king ? 1 : 0)],
  ] as const)('cannot confirm a %s reset', (_, build, count) => {
    open(build());
    tap(button(/^Reset/));
    wait(150);
    tap(screen.getAllByRole('button', { name: /^Reset/ }).pop()!);
    expect(count(saved())).toBe(1);
    wait(300);
    tap(screen.getAllByRole('button', { name: /^Reset/ }).pop()!);
    expect(count(saved())).toBe(0);
  });

  it('cannot answer "Who won?" by mistake after Next Game', () => {
    open(revealed());
    tap(button(/^Reveal the Traitors?$/));
    wait(400);
    tap(button('Reveal the Faithful mission'));
    wait(400);
    tap(button('Next Game'));
    wait(200);
    tap(button(/Traitors/));
    expect(saved().phase).toBe('revealed');
    expect(saved().rounds[0].winner).toBeNull();
    wait(300);
    tap(button(/Traitors/));
    expect(saved().rounds[0].winner).toBe('traitors');
    expect(saved().phase).toBe('dealing');
  });

  it('cannot skip a stage of the reveal', () => {
    open(revealed());
    tap(button(/^Reveal the Traitors?$/));
    wait(100);
    tap(button('Reveal the Faithful mission'));
    expect(screen.queryByRole('button', { name: 'Next Game' })).not.toBeInTheDocument();
    wait(300);
    tap(button('Reveal the Faithful mission'));
    expect(button('Next Game')).toBeInTheDocument();
  });

  it('cannot confirm "End round & reveal"', () => {
    let s = game.startRound(sessionWith('traitors')).session!;
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    open(s);
    tap(button('End round & reveal'));
    wait(120);
    tap(button('Reveal'));
    expect(saved().phase).toBe('playing');
  });

  it('saves an Americano match once, not twice', () => {
    open(game.startAmericano(sessionWith('americano')).session!);
    tap(button('Save match'));
    wait(150);
    tap(button('Save match'));
    expect(screen.getByRole('heading', { name: 'Match 2 of 7' })).toBeInTheDocument();
    expect(saved().americano!.results.filter((r) => r !== null)).toHaveLength(1);
    // The score steppers are not slowed down: quick repeated taps all count.
    wait(300);
    const more = screen.getAllByRole('button', { name: /^More points for/ })[0];
    tap(more);
    tap(more);
    tap(more);
    expect(document.querySelector('.stepper output')).toHaveTextContent('11');
    tap(button('Save match'));
    expect(saved().americano!.results.filter((r) => r !== null)).toHaveLength(2);
  });

  it.each(['Kings held', 'Challengers won'])('records "%s" once, not twice', (result) => {
    open(game.startKing(sessionWith('king')).session!);
    tap(button(result));
    wait(150);
    tap(button(result));
    expect(saved().king!.log).toHaveLength(1);
    wait(300);
    tap(button(result));
    expect(saved().king!.log).toHaveLength(2);
  });

  it('removes one player, not the next one down as well', () => {
    open(sessionWith('traitors'));
    tap(screen.getAllByRole('button', { name: /^Remove/ })[0]);
    wait(150);
    tap(screen.getAllByRole('button', { name: /^Remove/ })[0]);
    expect(saved().players.map((p) => p.name)).toEqual(SEVEN.slice(1));
  });

  it('does not press what a closing sheet uncovers', () => {
    open(sessionWith('traitors'));
    tap(button('How it works'));
    wait(400);
    tap(button('Got it'));
    wait(100);
    tap(button('Start Game'));
    expect(saved().phase).toBe('setup');
  });

  it('never slows the keyboard: Enter adds players back to back', () => {
    open(game.chooseMode(game.createSession(), 'traitors'));
    const box = screen.getByLabelText('Player name');
    for (const name of ['Ana', 'Ben', 'Cal']) {
      fireEvent.change(box, { target: { value: name } });
      fireEvent.submit(box.closest('form')!);
    }
    expect(saved().players.map((p) => p.name)).toEqual(['Ana', 'Ben', 'Cal']);
    // A keyboard press of a button (no tap count) is never swallowed either.
    fireEvent.click(button('Start Game'));
    expect(saved().phase).toBe('dealing');
  });
});
