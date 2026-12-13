/**
 * Defects found by an independent read of the code, each pinned by a test:
 * two copies of the app open at once, a "Resume" button that did not resume,
 * names that collide with JavaScript's own, an instruction that contradicted
 * the score entry, autocorrect on names, and taps lost after closing a sheet.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import * as game from './game';
import { loadSession, parseSession, saveSession, STORAGE_KEY } from './storage';
import { setTapGuardMs } from './tapGuard';
import type { Session } from './types';

const SEVEN = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'];
function sessionWith(names: string[], mode: 'traitors' | 'americano' | 'king' = 'traitors'): Session {
  let s = game.chooseMode(game.createSession(), mode);
  names.forEach((name, i) => {
    s = game.addPlayer(s, name, `id${i}`).session!;
  });
  return s;
}
const saved = () => {
  const loaded = loadSession();
  if (loaded.status !== 'ok') throw new Error('nothing saved');
  return loaded.session;
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const recorded = (s: Session) => s.americano!.results.filter((r) => r !== null).length;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the same link open twice', () => {
  const start = () => game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 9);
  /** The other copy of the app plays on and saves. */
  function otherCopyPlays(matches: number) {
    let s = saved();
    for (let i = 0; i < matches; i++) s = game.recordMatch(s, 10);
    saveSession(s);
    return s;
  }

  it('a copy coming back to the front picks up the newer game instead of overwriting it', () => {
    saveSession(start());
    render(<App passDelayMs={0} />);
    expect(screen.getByRole('heading', { name: 'Match 2 of 7' })).toBeInTheDocument();

    otherCopyPlays(3);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByRole('heading', { name: 'Match 5 of 7' })).toBeInTheDocument();

    fireEvent.click(button('Save match'));
    expect(recorded(saved())).toBe(5);
  });

  it('a copy in the background keeps up as the other one saves', () => {
    saveSession(start());
    render(<App passDelayMs={0} />);
    otherCopyPlays(2);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })));
    expect(screen.getByRole('heading', { name: 'Match 4 of 7' })).toBeInTheDocument();
    // Saves to anything else are none of its business.
    otherCopyPlays(1);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' })));
    expect(screen.getByRole('heading', { name: 'Match 4 of 7' })).toBeInTheDocument();
  });

  it('closes a sheet that no longer applies and shows where the game really is', () => {
    const s = game.goHome(game.returnToSetup(start()));
    saveSession(s);
    render(<App passDelayMs={0} />);
    fireEvent.click(button('Reset all games'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    saveSession(game.resetAll(s)); // the other copy has already reset
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset all games' })).not.toBeInTheDocument();
  });

  it('does nothing when nothing has changed (an ordinary unlock of the phone)', () => {
    saveSession(start());
    render(<App passDelayMs={0} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^More points for/ })[0]);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => void window.dispatchEvent(new Event('pageshow')));
    // The half-entered score is still there.
    expect(document.querySelector('.stepper output')).toHaveTextContent('9');
    expect(screen.getByRole('heading', { name: 'Match 2 of 7' })).toBeInTheDocument();
  });

  it('keeps what is on screen when the browser is refusing to save', () => {
    saveSession(start());
    render(<App passDelayMs={0} />);
    const stale = localStorage.getItem(STORAGE_KEY)!;
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    fireEvent.click(button('Save match'));
    fireEvent.click(button('Save match'));
    expect(screen.getByRole('heading', { name: 'Match 4 of 7' })).toBeInTheDocument();
    refuse.mockRestore();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(stale);
    // Coming back to the front must not throw away the two unsaved matches.
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByRole('heading', { name: 'Match 4 of 7' })).toBeInTheDocument();
  });
});

describe('"Resume Game" means resume', () => {
  it('Americano: same players resumes; a changed list says Start Game, unlocks the points and starts afresh', () => {
    const five = SEVEN.slice(0, 5);
    const inProgress = game.returnToSetup(game.recordMatch(game.startAmericano(sessionWith(five, 'americano')).session!, 9));
    saveSession(inProgress);
    const { unmount } = render(<App passDelayMs={0} />);
    expect(button('Resume Game')).toBeInTheDocument();
    expect(button('20')).toBeDisabled();
    unmount();

    saveSession(game.addPlayer(inProgress, 'Fay', 'id5').session!);
    render(<App passDelayMs={0} />);
    expect(screen.queryByRole('button', { name: 'Resume Game' })).not.toBeInTheDocument();
    expect(button('20')).toBeEnabled();
    fireEvent.click(button('Start Game'));
    expect(screen.getByRole('heading', { name: 'Match 1 of 6' })).toBeInTheDocument();
    expect(saved().results).toHaveLength(1); // the old game's points are kept
  });

  it('King of the Court: same players resumes; a changed list says Start Game and unlocks the settings', () => {
    const inProgress = game.returnToSetup(game.recordChallenge(game.startKing(sessionWith(SEVEN.slice(0, 5), 'king')).session!, 'held'));
    saveSession(inProgress);
    const { unmount } = render(<App passDelayMs={0} />);
    expect(button('Resume Game')).toBeInTheDocument();
    expect(button('7')).toBeDisabled();
    unmount();

    saveSession(game.addPlayer(inProgress, 'Fay', 'id5').session!);
    render(<App passDelayMs={0} />);
    expect(screen.queryByRole('button', { name: 'Resume Game' })).not.toBeInTheDocument();
    expect(button('7')).toBeEnabled();
    fireEvent.click(button('Start Game'));
    expect(screen.getByRole('heading', { name: 'Challenge 1' })).toBeInTheDocument();
    expect(saved().results).toHaveLength(1);
  });

  it('the logic and the label agree', () => {
    const s = game.returnToSetup(game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 9));
    expect(game.americanoResumable(s)).toBe(true);
    const swapped: Session = { ...s, players: [...s.players.slice(0, 6), { id: 'new', name: 'Hal' }] };
    expect(game.americanoResumable(swapped)).toBe(false);
    const k = game.returnToSetup(game.recordChallenge(game.startKing(sessionWith(SEVEN, 'king')).session!, 'won'));
    expect(game.kingResumable(k)).toBe(true);
    expect(game.kingResumable({ ...k, players: [...k.players.slice(0, 6), { id: 'new', name: 'Hal' }] })).toBe(false);
    expect(game.kingResumable(game.startKing(sessionWith(SEVEN, 'king')).session!)).toBe(false); // nothing played yet
  });
});

describe('names that JavaScript already uses', () => {
  const ODD = ['Constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'Ana', 'Ben'];

  it('a whole day with them saves, reloads and stays fair', () => {
    let s = game.setTraitorCount(sessionWith(ODD), 2);
    for (let round = 0; round < 7; round++) {
      s = game.startRound(s).session!;
      while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
      s = game.returnToSetup(game.setWinner(game.revealRound(s), round % 2 ? 'faithful' : 'traitors'));
      const reloaded = parseSession(JSON.parse(JSON.stringify(s)));
      expect(reloaded, `round ${round + 1} would not reload`).not.toBeNull();
      expect(reloaded).toEqual(s);
    }
    // Seven players, two Traitors, seven rounds: exactly two turns each.
    expect(ODD.map((name) => game.timesTraitor(s, name))).toEqual([2, 2, 2, 2, 2, 2, 2]);
    expect(Object.keys(s.history).sort()).toEqual(ODD.map(game.normaliseName).sort());
  });

  it('they can be renamed to and from, carrying their history', () => {
    let s = game.setTraitorCount(sessionWith(ODD), 6);
    s = game.startRound(s).session!;
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    s = game.returnToSetup(game.revealRound(s));
    const before = game.timesTraitor(s, '__proto__');
    s = game.renamePlayer(s, 'id1', 'Proto').session!;
    expect(game.timesTraitor(s, 'Proto')).toBe(before);
    expect(game.timesTraitor(s, '__proto__')).toBe(0);
    s = game.renamePlayer(s, 'id1', 'isPrototypeOf').session!;
    expect(game.timesTraitor(s, 'isPrototypeOf')).toBe(before);
    expect(parseSession(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('someone new called "Constructor" has no made-up history', () => {
    const s = sessionWith(SEVEN);
    expect(game.timesTraitor(s, 'Constructor')).toBe(0);
    expect(game.renamePlayer(s, 'id0', 'Constructor').session?.players[0].name).toBe('Constructor');
    expect(game.renamePlayer(s, 'id0', 'toString').error).toBeUndefined();
  });
});

describe('small print and typing', () => {
  it.each([
    [12, 'three'],
    [16, 'four'],
    [20, 'five'],
    [24, 'six'],
  ])('Americano to %i says play that many points, and each player serves %s', (points, serves) => {
    saveSession(game.startAmericano(game.setAmericanoPoints(sessionWith(SEVEN, 'americano'), points)).session!);
    render(<App passDelayMs={0} />);
    expect(screen.getByText(`Play ${points} points, rally scoring. Each player serves ${serves}.`)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Scores add up to ${points}`))).toBeInTheDocument();
    expect(screen.queryByText(/First to/)).not.toBeInTheDocument();
  });

  it('name boxes do not let the phone autocorrect a name into a different one', () => {
    saveSession(sessionWith(SEVEN));
    render(<App passDelayMs={0} />);
    fireEvent.click(button('Edit Ana'));
    const boxes = screen.getAllByRole('textbox');
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box).toHaveAttribute('autocorrect', 'off');
      expect(box).toHaveAttribute('spellcheck', 'false');
      expect(box).toHaveAttribute('autocomplete', 'off');
    }
  });

  it('a name starting with an emoji gets a whole emoji as its initial', () => {
    saveSession(sessionWith(['😀Sam', 'éva', 'Ben']));
    render(<App passDelayMs={0} />);
    expect([...document.querySelectorAll('.avatar')].map((a) => a.textContent)).toEqual(['😀', 'É', 'B']);
  });
});

describe('taps after closing a sheet', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
    setTapGuardMs(350);
  });
  afterEach(() => {
    setTapGuardMs(0);
    vi.useRealTimers();
  });
  const tap = (el: Element) => fireEvent.click(el, { detail: 1 });
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  it('are only ignored briefly: dismissing "Who won?" and tapping Next Game again works within half a second', () => {
    let s = game.startRound(sessionWith(SEVEN)).session!;
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    saveSession(game.revealRound(s));
    render(<App passDelayMs={0} />);
    wait(1000);
    tap(button(/^Reveal the Traitors?$/));
    wait(500);
    tap(button('Reveal the Faithful mission'));
    wait(500);
    tap(button('Next Game'));
    wait(500);
    expect(screen.getByRole('heading', { name: 'Who won?' })).toBeInTheDocument();
    tap(document.querySelector('.backdrop')!); // tap outside: it slides away
    wait(200);
    tap(button('Next Game')); // too soon: still sliding
    wait(300);
    expect(screen.queryByRole('heading', { name: 'Who won?' })).not.toBeInTheDocument();
    tap(button('Next Game')); // half a second after dismissing
    wait(50);
    expect(screen.getByRole('heading', { name: 'Who won?' })).toBeInTheDocument();
  });
});
