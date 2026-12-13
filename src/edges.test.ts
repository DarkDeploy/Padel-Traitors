/**
 * Edge cases found by deliberately breaking the rules one small change at a
 * time and seeing which breaks no test noticed. Each test here pins down one
 * of those: boundaries, tie-breaks, "only this one thing is true" cases and
 * damaged saved data.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAmericano, schedule, standings } from './americano';
import * as game from './game';
import { createKing, kingStandings } from './king';
import { dayLeaderboard, hasDayPoints } from './leaderboard';
import { pickMission } from './missions';
import { loadSession, parseSession, saveSession } from './storage';
import type { Session } from './types';

const SEVEN = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'];

function sessionWith(names: string[], mode: 'traitors' | 'americano' | 'king' = 'traitors'): Session {
  let s = game.chooseMode(game.createSession(), mode);
  names.forEach((name, i) => {
    s = game.addPlayer(s, name, `id${i}`).session!;
  });
  return s;
}
function playRound(s: Session, winner: 'faithful' | 'traitors' | null = 'faithful'): Session {
  s = game.startRound(s).session!;
  while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
  return game.returnToSetup(game.setWinner(game.revealRound(s), winner));
}

describe('player names', () => {
  it('accepts a name of exactly the maximum length and refuses one character more', () => {
    const s = sessionWith([]);
    expect(game.MAX_NAME_LENGTH).toBe(24);
    expect(game.addPlayer(s, 'x'.repeat(24)).session?.players).toHaveLength(1);
    expect(game.addPlayer(s, 'x'.repeat(25)).error).toMatch(/at most 24/);
    // Spaces around the name do not count towards the limit.
    expect(game.addPlayer(s, `  ${'x'.repeat(24)}  `).session?.players[0].name).toBe('x'.repeat(24));
  });

  it('someone who has never played has been a Traitor zero times', () => {
    expect(game.timesTraitor(sessionWith(SEVEN), 'Ana')).toBe(0);
    expect(game.timesTraitor(sessionWith(SEVEN), 'Nobody')).toBe(0);
  });

  describe('renaming onto a name that already has records is refused, whichever record it is', () => {
    it('a past Traitors round', () => {
      let s = playRound(sessionWith(SEVEN));
      s = game.removePlayer(s, 'id0'); // Ana leaves; her round stays on the books
      expect(game.renamePlayer(s, 'id1', 'ana').error).toMatch(/already played/);
    });

    it('only Traitor history (no round on record)', () => {
      const played = playRound(sessionWith(SEVEN));
      const s = game.removePlayer({ ...played, rounds: [] }, 'id0');
      expect(game.renamePlayer(s, 'id1', 'Ana').error).toMatch(/already played/);
    });

    it('only a round on record (no Traitor history)', () => {
      const played = playRound(sessionWith(SEVEN));
      const s = game.removePlayer({ ...played, history: {} }, 'id0');
      expect(game.renamePlayer(s, 'id1', 'Ana').error).toMatch(/already played/);
    });

    it('a round where the others played too: one matching name is enough', () => {
      const s = game.removePlayer(playRound(sessionWith(SEVEN)), 'id0');
      expect(s.rounds[0].players).toHaveLength(7);
      expect(game.renamePlayer({ ...s, history: {} }, 'id1', 'Ana').error).toMatch(/already played/);
    });

    it('only a finished Americano or King game', () => {
      let s = game.startAmericano(sessionWith(SEVEN, 'americano')).session!;
      s = game.finishAmericano(game.recordMatch(s, 9));
      s = game.removePlayer(s, 'id0');
      expect(s.rounds).toHaveLength(0);
      expect(game.renamePlayer(s, 'id1', 'Ana').error).toMatch(/already played/);
    });

    it('a brand new name is fine, and so is fixing the capitals of your own', () => {
      const s = playRound(sessionWith(SEVEN));
      expect(game.renamePlayer(s, 'id0', 'Anna').session?.players[0].name).toBe('Anna');
      expect(game.renamePlayer(s, 'id0', 'ANA').session?.players[0].name).toBe('ANA');
    });
  });
});

describe('standings order', () => {
  it('Americano: most points first, whatever order people were entered in', () => {
    // Pair B wins the first match 12-4; one player sits it out.
    const state = { ...createAmericano(['a', 'b', 'c', 'd', 'e'], 16), results: [4, null, null, null, null] };
    const first = schedule(5)[0];
    const ids = (seats: readonly number[]) => seats.map((seat) => state.playerIds[seat]).sort();
    const table = standings(state);
    expect(table.map((r) => r.points)).toEqual([12, 12, 4, 4, 0]);
    expect(table.slice(0, 2).map((r) => r.id).sort()).toEqual(ids(first.b));
    expect(table.slice(2, 4).map((r) => r.id).sort()).toEqual(ids(first.a));
    expect(table[4]).toMatchObject({ id: ids(first.out)[0], played: 0 });
  });

  it('Americano: on equal points, whoever has played fewer matches ranks higher', () => {
    // After two matches someone has 8 points from one match and someone has 8 from two.
    const state = { ...createAmericano(['a', 'b', 'c', 'd', 'e'], 16), results: [8, 0, null, null, null] };
    const table = standings(state);
    for (let i = 1; i < table.length; i++) {
      const [above, below] = [table[i - 1], table[i]];
      expect(above.points).toBeGreaterThanOrEqual(below.points);
      if (above.points === below.points) expect(above.played).toBeLessThanOrEqual(below.played);
    }
    const tied = table.filter((r) => r.points === 8);
    expect(new Set(tied.map((r) => r.played)).size).toBeGreaterThan(1); // the tie-break really was exercised
  });

  it('King of the Court: most points first, starting order breaking ties', () => {
    // Kings a+b lose at once to c+d, who then hold twice.
    const state = { ...createKing(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 5, 5), log: ['won', 'held', 'held'] as ('held' | 'won')[] };
    const table = kingStandings(state);
    expect(table.map((r) => r.id)).toEqual(['c', 'd', 'a', 'b', 'e', 'f', 'g']);
    expect(table.map((r) => r.points)).toEqual([10, 10, 0, 0, 0, 0, 0]);
  });

  it('day leaderboard: highest total first, then alphabetical', () => {
    let s = sessionWith(['Zed', 'Amy', 'Bob', 'Cat'], 'king');
    s = game.recordChallenge(game.startKing(s).session!, 'won'); // Bob + Cat take the court
    s = game.finishKing(game.recordChallenge(s, 'held'));
    const board = dayLeaderboard(s);
    expect(board.map((r) => [r.name, r.total])).toEqual([
      ['Bob', 5],
      ['Cat', 5],
      ['Amy', 0],
      ['Zed', 0],
    ]);
  });
});

describe('"is there anything to show or reset?"', () => {
  it('a single Americano point is enough to count as day points', () => {
    let s = game.startAmericano(sessionWith(SEVEN, 'americano')).session!;
    expect(hasDayPoints(s)).toBe(false);
    s = game.recordMatch(s, 1);
    expect(dayLeaderboard(s).some((r) => r.total === 1)).toBe(true);
    expect(hasDayPoints(s)).toBe(true);
  });

  it('a single point from holding the court is enough to count as day points', () => {
    let s = game.setKingOptions(sessionWith(SEVEN, 'king'), { holdPoints: 1 });
    s = game.recordChallenge(game.startKing(s).session!, 'held');
    expect(Math.max(...dayLeaderboard(s).map((r) => r.total))).toBe(1);
    expect(hasDayPoints(s)).toBe(true);
  });

  it('a player with no points has a total of exactly zero', () => {
    expect(dayLeaderboard(sessionWith(SEVEN)).map((r) => r.total)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  const nothing = sessionWith(SEVEN);
  const cases: [string, () => Session][] = [
    ['one finished Traitors round and nothing else', () => playRound(nothing, null)],
    ['a Traitors deal in progress', () => game.startRound(nothing).session!],
    ['one finished Americano and nothing else', () => game.finishAmericano(game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 3))],
    ['one Americano match recorded, game still going', () => game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 3)],
    ['one King challenge recorded, game still going', () => game.recordChallenge(game.startKing(sessionWith(SEVEN, 'king')).session!, 'held')],
  ];
  it.each(cases)('there is game data with only %s', (_, build) => {
    expect(game.hasGameData(build())).toBe(true);
  });

  it('there is no game data before anything is played, even with a game started', () => {
    expect(game.hasGameData(nothing)).toBe(false);
    expect(game.hasGameData(game.startAmericano(sessionWith(SEVEN, 'americano')).session!)).toBe(false);
    expect(game.hasGameData(game.startKing(sessionWith(SEVEN, 'king')).session!)).toBe(false);
  });

  it('an Americano counts as in progress only between its first and last match', () => {
    let s = game.startAmericano(sessionWith(SEVEN, 'americano')).session!;
    expect(game.americanoInProgress(s)).toBe(false);
    s = game.recordMatch(s, 5);
    expect(game.americanoInProgress(s)).toBe(true);
    while (s.americano!.results.includes(null)) s = game.recordMatch(s, 5);
    expect(game.americanoInProgress(s)).toBe(false);
  });
});

describe('carrying on a game after changing who is playing', () => {
  it('Americano starts afresh, banking the old one, when a player has been swapped', () => {
    let s = game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 9);
    s = game.returnToSetup(s);
    // Same head-count, one different person: not the same game.
    const swapped: Session = { ...s, players: [...s.players.slice(0, 6), { id: 'new', name: 'Hal' }] };
    const next = game.startAmericano(swapped).session!;
    expect(next.americano!.playerIds).toContain('new');
    expect(next.americano!.results.every((r) => r === null)).toBe(true);
    expect(next.results).toHaveLength(1);
    // Unchanged players: it resumes where it was.
    expect(game.startAmericano(s).session!.americano!.results[0]).toBe(9);
  });

  it('King of the Court starts afresh, banking the old one, when a player has been swapped', () => {
    let s = game.recordChallenge(game.startKing(sessionWith(SEVEN, 'king')).session!, 'held');
    s = game.returnToSetup(s);
    const swapped: Session = { ...s, players: [...s.players.slice(0, 6), { id: 'new', name: 'Hal' }] };
    const next = game.startKing(swapped).session!;
    expect(next.king!.order).toContain('new');
    expect(next.king!.log).toHaveLength(0);
    expect(next.results).toHaveLength(1);
    expect(game.startKing(s).session!.king!.log).toHaveLength(1);
  });
});

describe('damaged saved data is rejected field by field', () => {
  const good = (): Session => {
    let s = playRound(sessionWith(SEVEN), 'traitors');
    s = game.chooseMode(game.goHome(s), 'americano');
    return game.recordMatch(game.startAmericano(s).session!, 7);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const damaged = (change: (s: any) => void) => {
    const copy = JSON.parse(JSON.stringify(good()));
    change(copy);
    return parseSession(copy);
  };
  const someone = (s: Session) => Object.keys(s.history)[0];

  it('the undamaged day loads', () => {
    const day = good();
    expect(parseSession(JSON.parse(JSON.stringify(day)))).toEqual(day);
  });

  it.each([
    ['history entry that is not an object', (s: any) => (s.history[someone(s)] = 'x')],
    ['negative times-as-Traitor', (s: any) => (s.history[someone(s)].timesTraitor = -1)],
    ['times-as-Traitor as text', (s: any) => (s.history[someone(s)].timesTraitor = '2')],
    ['fractional rounds played', (s: any) => (s.history[someone(s)].roundsPlayed = 1.5)],
    ['missing rounds played', (s: any) => delete s.history[someone(s)].roundsPlayed],
    ['fair share as text', (s: any) => (s.history[someone(s)].fairShare = '0.3')],
    ['negative fair share', (s: any) => (s.history[someone(s)].fairShare = -0.1)],
    ['fair share that is not a number at all', (s: any) => (s.history[someone(s)].fairShare = null)],
    ['a round that is not an object', (s: any) => (s.rounds[0] = 7)],
    ['round number zero', (s: any) => (s.rounds[0].round = 0)],
    ['round number as text', (s: any) => (s.rounds[0].round = '1')],
    ['a round with an unknown Faithful mission', (s: any) => (s.rounds[0].faithfulMissionId = 'gone')],
    ['a round whose mission id is not text', (s: any) => (s.rounds[0].faithfulMissionId = 3)],
    ['a round with an unknown on-court dare', (s: any) => (s.rounds[0].courtDareId = 'gone')],
    ['a round whose on-court dare is not text', (s: any) => (s.rounds[0].courtDareId = 3)],
    ['a round with an unknown off-court dare', (s: any) => (s.rounds[0].sideDareId = 'gone')],
    ['a round with no Traitors', (s: any) => (s.rounds[0].traitors = [])],
    ['a round with a made-up winner', (s: any) => (s.rounds[0].winner = 'everyone')],
    ['an Americano that is not an object', (s: any) => (s.americano = 5)],
    ['an Americano with zero points per match', (s: any) => (s.americano.pointsPerMatch = 0)],
    ['an Americano with points per match as text', (s: any) => (s.americano.pointsPerMatch = '16')],
    ['an Americano score higher than the match total', (s: any) => (s.americano.results[0] = 99)],
    ['an Americano with a player who is not in the list', (s: any) => (s.americano.playerIds[0] = 'ghost')],
    ['an Americano with the wrong number of matches', (s: any) => s.americano.results.pop()],
    ['a player that is not an object', (s: any) => (s.players[0] = 'Ana')],
    ['a player whose id is not text', (s: any) => (s.players[0].id = 1)],
    ['a player whose name is not text', (s: any) => (s.players[0].name = 1)],
    ['a player with no name at all', (s: any) => delete s.players[0].name],
    ['number of Traitors as text', (s: any) => (s.traitorCount = '2')],
    ['zero Traitors', (s: any) => (s.traitorCount = 0)],
    ['completed rounds as text', (s: any) => (s.completedRounds = '1')],
    ['Americano points setting as text', (s: any) => (s.americanoPoints = '16')],
    ['King challenge length as text', (s: any) => (s.kingChallengeTo = '5')],
    ['King hold points as text', (s: any) => (s.kingHoldPoints = '5')],
    ['King hold points of zero', (s: any) => (s.kingHoldPoints = 0)],
  ])('%s', (_, change) => {
    expect(damaged(change)).toBeNull();
  });

  describe('a deal in progress', () => {
    const dealing = () => game.startRound(game.setTraitorCount(sessionWith(SEVEN), 2)).session!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const damagedDeal = (change: (s: any) => void) => {
      const copy = JSON.parse(JSON.stringify(dealing()));
      change(copy);
      return parseSession(copy);
    };

    it('loads when undamaged', () => {
      const deal = dealing();
      expect(parseSession(JSON.parse(JSON.stringify(deal)))).toEqual(deal);
    });

    it.each([
      ['round number zero', (s: any) => (s.current.round = 0)],
      ['round number as text', (s: any) => (s.current.round = '1')],
      ['the same Traitor listed twice', (s: any) => (s.current.traitorIds[1] = s.current.traitorIds[0])],
      ['a Traitor who is not in the deal', (s: any) => (s.current.traitorIds[0] = 'ghost')],
      ['every Traitor missing from the deal', (s: any) => (s.current.traitorIds = ['ghost', 'spectre'])],
      ['no Traitors', (s: any) => (s.current.traitorIds = [])],
      ['an unknown Faithful mission', (s: any) => (s.current.faithfulMissionId = 'gone')],
      ['an unknown dare', (s: any) => (s.current.courtDareId = 'gone')],
      ['a turn number past the last player', (s: any) => (s.current.revealIndex = 99)],
    ])('is rejected with %s', (_, change) => {
      expect(damagedDeal(change)).toBeNull();
    });
  });

  it('accepts the smallest settings the app offers', () => {
    let s = game.setKingOptions(sessionWith(SEVEN, 'king'), { challengeTo: 3, holdPoints: 1 });
    s = game.recordChallenge(game.startKing(s).session!, 'held');
    expect(parseSession(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('when the browser will not store anything (private mode, storage switched off)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('saving reports failure rather than pretending, and loading starts empty', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('storage is disabled');
    });
    expect(saveSession(sessionWith(SEVEN))).toBe(false);
    expect(loadSession()).toEqual({ status: 'empty' });
  });
});

describe('choosing the next mission', () => {
  const pool = [
    { id: 'one', title: 'One', text: '' },
    { id: 'two', title: 'Two', text: '' },
  ];

  it('never repeats the last one, even when there are only two to choose from', () => {
    for (let pick = 0; pick < 2; pick++) {
      expect(pickMission(pool, 'one', (n) => pick % n).id).toBe('two');
      expect(pickMission(pool, 'two', (n) => pick % n).id).toBe('one');
    }
  });

  it('repeats only when there is nothing else', () => {
    expect(pickMission([pool[0]], 'one', () => 0).id).toBe('one');
  });
});
