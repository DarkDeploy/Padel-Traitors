/** Rules for the mode picker, Americano, King of the Court and the scoped resets, at the game-logic level. */
import { nextMatchIndex, schedule, standings } from './americano';
import * as game from './game';
import { position } from './king';
import { dayLeaderboard } from './leaderboard';
import { parseSession } from './storage';
import { seededRandomInt } from './test/seeded';
import type { Mode, Session } from './types';

const NAMES = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

/** A session at the given mode's setup screen with the first n players added (ids id0, id1, …). */
function at(mode: Mode, n: number): Session {
  let s = game.chooseMode(game.createSession(), mode);
  for (let i = 0; i < n; i++) s = game.addPlayer(s, NAMES[i], `id${i}`).session!;
  return s;
}
const start = (r: game.Result) => {
  expect(r.error).toBeUndefined();
  return r.session!;
};
const reloads = (s: Session) => expect(parseSession(JSON.parse(JSON.stringify(s)))).toEqual(s);
const points = (s: Session, name: string) => dayLeaderboard(s).find((r) => r.name === name)!;

describe('mode picker', () => {
  it('starts on the home screen and enters each mode at its setup', () => {
    const s = game.createSession();
    expect(s.phase).toBe('home');
    expect(game.chooseMode(s, 'traitors').phase).toBe('setup');
    expect(game.chooseMode(s, 'americano').phase).toBe('americano-setup');
    expect(game.chooseMode(s, 'king').phase).toBe('king-setup');
  });

  it('shares one player list between the modes', () => {
    let s = at('traitors', 5);
    s = game.chooseMode(game.goHome(s), 'americano');
    expect(s.players.map((p) => p.name)).toEqual(NAMES.slice(0, 5));
    s = game.addPlayer(s, 'Fay', 'id5').session!;
    s = game.chooseMode(game.goHome(s), 'king');
    expect(s.players).toHaveLength(6);
    reloads(s);
  });

  it('only goes home from a setup screen, and only picks a mode from home', () => {
    const dealing = start(game.startRound(at('traitors', 4), seededRandomInt(1)));
    expect(game.goHome(dealing)).toBe(dealing);
    expect(game.chooseMode(dealing, 'king')).toBe(dealing);
    const inAmericano = start(game.startAmericano(at('americano', 4)));
    expect(game.goHome(inAmericano)).toBe(inAmericano);
    const setup = at('king', 4);
    expect(game.chooseMode(setup, 'americano')).toBe(setup);
  });

  it('cannot change players in the middle of a game in any mode', () => {
    for (const s of [
      start(game.startRound(at('traitors', 4), seededRandomInt(2))),
      start(game.startAmericano(at('americano', 4))),
      start(game.startKing(at('king', 4))),
    ]) {
      expect(game.addPlayer(s, 'Zed').error).toBeTruthy();
      expect(game.renamePlayer(s, 'id0', 'Zed').error).toBeTruthy();
      expect(game.removePlayer(s, 'id0')).toBe(s);
    }
  });
});

describe('americano', () => {
  it('needs four players', () => {
    expect(game.startAmericano(at('americano', 3)).error).toMatch(/four/);
    expect(game.startAmericano(at('traitors', 5)).error).toBeTruthy(); // wrong screen
  });

  it('plays the whole schedule in order with the chosen points', () => {
    let s = game.setAmericanoPoints(at('americano', 7), 20);
    s = start(game.startAmericano(s));
    expect(s.phase).toBe('americano');
    expect(s.americano!.pointsPerMatch).toBe(20);
    expect(s.americano!.results).toHaveLength(7);
    reloads(s);
    for (let i = 0; i < 7; i++) {
      expect(nextMatchIndex(s.americano!)).toBe(i);
      s = game.recordMatch(s, 12);
      reloads(s);
    }
    expect(nextMatchIndex(s.americano!)).toBe(-1);
    expect(game.recordMatch(s, 5)).toBe(s); // nothing left to record
    const table = standings(s.americano!);
    expect(table.every((r) => r.played === 4)).toBe(true);
    expect(table.reduce((n, r) => n + r.points, 0)).toBe(7 * 20 * 2);
  });

  it('rejects impossible scores', () => {
    const s = start(game.startAmericano(at('americano', 4)));
    for (const bad of [-1, 17, 2.5, NaN, Infinity]) expect(game.recordMatch(s, bad)).toBe(s);
    expect(game.recordMatch(s, 0).americano!.results[0]).toBe(0);
    expect(game.recordMatch(s, 16).americano!.results[0]).toBe(16);
  });

  it('undoes one match at a time, including the last', () => {
    let s = start(game.startAmericano(at('americano', 4)));
    expect(game.undoMatch(s)).toBe(s);
    s = game.recordMatch(game.recordMatch(game.recordMatch(s, 9), 3), 16);
    expect(nextMatchIndex(s.americano!)).toBe(-1);
    s = game.undoMatch(s);
    expect(s.americano!.results).toEqual([9, 3, null]);
    s = game.undoMatch(game.undoMatch(s));
    expect(s.americano!.results).toEqual([null, null, null]);
    expect(game.undoMatch(s)).toBe(s);
  });

  it('keeps progress when you leave, and resumes the same game', () => {
    let s = game.recordMatch(start(game.startAmericano(at('americano', 5))), 10);
    s = game.returnToSetup(s);
    expect(s.phase).toBe('americano-setup');
    expect(game.americanoInProgress(s)).toBe(true);
    expect(game.setAmericanoPoints(s, 24)).toBe(s); // locked mid-game
    s = game.chooseMode(game.goHome(s), 'americano');
    const resumed = start(game.startAmericano(s));
    expect(resumed.americano).toBe(s.americano);
    expect(nextMatchIndex(resumed.americano!)).toBe(1);
  });

  it('banks the game on Finish, and a new one starts clean', () => {
    let s = start(game.startAmericano(at('americano', 4)));
    s = game.recordMatch(game.recordMatch(game.recordMatch(s, 10), 8), 6);
    s = game.finishAmericano(s);
    expect(s.phase).toBe('americano-setup');
    expect(s.americano).toBeNull();
    expect(s.results).toEqual([expect.objectContaining({ mode: 'americano' })]);
    const before = points(s, 'Ana').americano;
    expect(before).toBeGreaterThan(0);
    s = start(game.startAmericano(s));
    expect(s.americano!.results).toEqual([null, null, null]);
    expect(points(s, 'Ana').americano).toBe(before);
    reloads(s);
  });

  it('banks an unfinished game instead of dropping it when the line-up changes', () => {
    let s = game.recordMatch(start(game.startAmericano(at('americano', 5))), 10);
    s = game.returnToSetup(s);
    const ana = points(s, 'Ana').americano;
    s = game.addPlayer(s, 'Fay', 'id5').session!;
    s = start(game.startAmericano(s));
    expect(s.americano!.playerIds).toHaveLength(6);
    expect(s.results).toHaveLength(1);
    expect(points(s, 'Ana').americano).toBe(ana);
  });

  it('does not bank a game with nothing played', () => {
    let s = start(game.startAmericano(at('americano', 4)));
    s = game.finishAmericano(s);
    expect(s.results).toEqual([]);
  });

  it.each([4, 5, 6, 7, 8, 9, 10, 11, 12])('schedule for %i players is balanced', (n) => {
    const matches = schedule(n);
    const played = new Array(n).fill(0);
    const partners = new Set<string>();
    for (const m of matches) {
      const on = [...m.a, ...m.b];
      expect(new Set(on).size).toBe(4);
      expect(on.length + m.out.length).toBe(n);
      for (const p of on) played[p]++;
      for (const pair of [m.a, m.b]) {
        const key = [...pair].sort((x, y) => x - y).join('-');
        expect(partners.has(key)).toBe(false);
        partners.add(key);
      }
    }
    expect(new Set(played).size).toBe(1);
  });
});

describe('king of the court', () => {
  it('needs four players and uses the chosen settings', () => {
    expect(game.startKing(at('king', 3)).error).toMatch(/four/);
    let s = game.setKingOptions(at('king', 6), { challengeTo: 7 });
    s = game.setKingOptions(s, { holdPoints: 10 });
    expect([s.kingChallengeTo, s.kingHoldPoints]).toEqual([7, 10]);
    s = start(game.startKing(s));
    expect(s.king).toMatchObject({ challengeTo: 7, holdPoints: 10, log: [] });
    expect(s.king!.order).toEqual(['id0', 'id1', 'id2', 'id3', 'id4', 'id5']);
    reloads(s);
  });

  it('scores holds, moves the queue and undoes cleanly', () => {
    let s = start(game.startKing(game.setKingOptions(at('king', 7), { holdPoints: 3 })));
    expect(game.undoChallenge(s)).toBe(s);
    s = game.recordChallenge(s, 'held');
    expect(points(s, 'Ana').king).toBe(3);
    expect(points(s, 'Cal').king).toBe(0);
    s = game.recordChallenge(s, 'won');
    expect(position(s.king!).kings).toEqual(['id4', 'id5']);
    expect(points(s, 'Eli').king).toBe(0); // taking the throne scores nothing
    s = game.recordChallenge(s, 'held');
    expect(points(s, 'Eli').king).toBe(3);
    s = game.undoChallenge(s);
    expect(points(s, 'Eli').king).toBe(0);
    expect(s.king!.log).toEqual(['held', 'won']);
    reloads(s);
  });

  it('works with exactly four players (the same two pairs swap)', () => {
    let s = start(game.startKing(at('king', 4)));
    for (const outcome of ['held', 'won', 'held', 'won', 'won'] as const) {
      const p = position(s.king!);
      expect(new Set([...p.kings, ...p.challengers]).size).toBe(4);
      expect(p.waiting).toEqual([]);
      s = game.recordChallenge(s, outcome);
    }
    expect(points(s, 'Ana').king).toBe(5);
    expect(points(s, 'Cal').king).toBe(5);
  });

  it('locks settings mid-game, resumes, and banks on End game', () => {
    let s = game.recordChallenge(start(game.startKing(at('king', 5))), 'held');
    s = game.returnToSetup(s);
    expect(game.kingInProgress(s)).toBe(true);
    expect(game.setKingOptions(s, { holdPoints: 10 })).toBe(s);
    s = start(game.startKing(s));
    expect(s.king!.log).toEqual(['held']);
    s = game.finishKing(s);
    expect(s.phase).toBe('king-setup');
    expect(s.king).toBeNull();
    expect(s.results).toEqual([expect.objectContaining({ mode: 'king' })]);
    expect(points(s, 'Ana').king).toBe(5);
    expect(game.finishKing(s)).toBe(s); // only from inside a game
    reloads(s);
  });

  it('does not bank a game with no challenges played', () => {
    const s = game.finishKing(start(game.startKing(at('king', 5))));
    expect(s.results).toEqual([]);
  });
});

describe('changing players around games in progress', () => {
  it('removing a player banks the Americano they were in, and the day still reloads', () => {
    let s = game.recordMatch(start(game.startAmericano(at('americano', 5))), 10);
    s = game.removePlayer(game.returnToSetup(s), 'id0');
    expect(s.americano).toBeNull();
    expect(s.results[0].scores.find((x) => x.name === 'Ana')!.points).toBe(10);
    expect(points(s, 'Ana').americano).toBe(10); // still on the leaderboard after leaving
    reloads(s);
  });

  it('removing a player banks the King of the Court game they were in', () => {
    let s = game.recordChallenge(start(game.startKing(at('king', 5))), 'held');
    s = game.removePlayer(game.returnToSetup(s), 'id4');
    expect(s.king).toBeNull();
    expect(points(s, 'Ana').king).toBe(5);
    reloads(s);
  });

  it('a player who leaves and comes back keeps their points', () => {
    let s = game.recordMatch(start(game.startAmericano(at('americano', 5))), 10);
    s = game.removePlayer(game.returnToSetup(s), 'id0');
    s = game.addPlayer(s, ' ana ', 'again').session!;
    const rows = dayLeaderboard(s).filter((r) => r.name.trim().toLowerCase() === 'ana');
    expect(rows).toHaveLength(1);
    expect(rows[0].americano).toBe(10);
  });

  it('renaming moves banked scores and past rounds to the new name', () => {
    let s = game.recordChallenge(start(game.startKing(at('king', 5))), 'held');
    s = game.finishKing(s);
    s = game.chooseMode(game.goHome(s), 'traitors');
    s = start(game.startRound(s, seededRandomInt(3)));
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    s = game.returnToSetup(game.setWinner(game.revealRound(s), 'faithful'));
    const before = points(s, 'Ana');
    s = game.renamePlayer(s, 'id0', 'Anna').session!;
    expect(dayLeaderboard(s).some((r) => r.name === 'Ana')).toBe(false);
    expect(points(s, 'Anna')).toMatchObject({ king: before.king, traitors: before.traitors, total: before.total });
    reloads(s);
  });

  it('refuses a rename onto the name of someone who has already played and left', () => {
    let s = game.recordChallenge(start(game.startKing(at('king', 5))), 'held');
    s = game.removePlayer(game.returnToSetup(s), 'id0'); // Ana leaves with 5 points
    const r = game.renamePlayer(s, 'id1', 'ANA');
    expect(r.error).toMatch(/already played/);
    // Fixing your own capitalisation is always fine.
    expect(game.renamePlayer(s, 'id1', 'BEN').session!.players.find((p) => p.id === 'id1')!.name).toBe('BEN');
  });
});

describe('resets', () => {
  /** A day with something recorded in all three games. */
  function fullDay(): Session {
    let s = at('traitors', 5);
    s = start(game.startRound(s, seededRandomInt(4)));
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    s = game.returnToSetup(game.setWinner(game.revealRound(s), 'faithful'));
    s = game.chooseMode(game.goHome(s), 'americano');
    s = game.finishAmericano(game.recordMatch(start(game.startAmericano(s)), 9));
    s = game.returnToSetup(game.recordMatch(start(game.startAmericano(s)), 11));
    s = game.chooseMode(game.goHome(s), 'king');
    s = game.finishKing(game.recordChallenge(start(game.startKing(s)), 'held'));
    return game.returnToSetup(game.recordChallenge(start(game.startKing(s)), 'held'));
  }
  const totals = (s: Session) =>
    dayLeaderboard(s).reduce(
      (t, r) => ({ traitors: t.traitors + r.traitors, americano: t.americano + r.americano, king: t.king + r.king }),
      { traitors: 0, americano: 0, king: 0 },
    );

  it('has points in every game to begin with', () => {
    const t = totals(fullDay());
    expect(t.traitors).toBeGreaterThan(0);
    expect(t.americano).toBe((9 + 7 + 11 + 5) * 2);
    expect(t.king).toBe(20);
  });

  it.each(['traitors', 'americano', 'king'] as const)('resetting %s clears only that game', (mode) => {
    const day = fullDay();
    const before = totals(day);
    const s = game.resetMode(day, mode);
    const after = totals(s);
    for (const m of ['traitors', 'americano', 'king'] as const) {
      expect(after[m]).toBe(m === mode ? 0 : before[m]);
    }
    expect(s.players).toEqual(day.players);
    expect(s.phase).toBe(day.phase);
    reloads(s);
  });

  it('resetting Traitors also forgets who has been a Traitor', () => {
    const s = game.resetMode(fullDay(), 'traitors');
    expect([s.rounds, s.history, s.previousTraitors, s.completedRounds]).toEqual([[], {}, [], 0]);
    expect([s.previousFaithfulMissionId, s.previousCourtDareId, s.previousSideDareId]).toEqual([null, null, null]);
  });

  it('reset all clears every game but keeps players and settings', () => {
    let day = game.goHome(fullDay());
    day = { ...day, traitorCount: 2 };
    const s = game.resetAll(day);
    expect(totals(s)).toEqual({ traitors: 0, americano: 0, king: 0 });
    expect(game.hasGameData(s)).toBe(false);
    expect(s.phase).toBe('home');
    expect(s.players).toEqual(day.players);
    expect([s.traitorCount, s.americanoPoints, s.kingChallengeTo, s.kingHoldPoints]).toEqual([2, 16, 5, 5]);
    reloads(s);
  });

  it('resets are only offered where they make sense', () => {
    const day = fullDay(); // on King of the Court setup
    expect(game.resetAll(day)).toBe(day); // only from home
    const inGame = start(game.startKing(day));
    expect(game.resetMode(inGame, 'king')).toBe(inGame); // not mid-game
    expect(game.hasGameData(game.createSession())).toBe(false);
    expect(game.hasGameData(day)).toBe(true);
  });
});
