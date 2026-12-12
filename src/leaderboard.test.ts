import * as game from './game';
import { dayLeaderboard, hasDayPoints, TRAITORS_POINTS } from './leaderboard';
import { seededRandomInt } from './test/seeded';
import type { Session } from './types';

function withPlayers(names: string[]): Session {
  let s = game.createSession();
  s = game.chooseMode(s, 'traitors');
  names.forEach((name, i) => {
    s = game.addPlayer(s, name, `id${i}`).session!;
  });
  return s;
}

const row = (s: Session, name: string) => dayLeaderboard(s).find((r) => r.name === name)!;

describe('day leaderboard', () => {
  it('starts empty', () => {
    const s = withPlayers(['Ana', 'Ben', 'Cal', 'Dee']);
    expect(hasDayPoints(s)).toBe(false);
    expect(dayLeaderboard(s)).toHaveLength(4);
  });

  it('scores Traitors rounds by side once a winner is recorded', () => {
    let s = game.startRound(withPlayers(['Ana', 'Ben', 'Cal', 'Dee']), seededRandomInt(1)).session!;
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    s = game.revealRound(s);
    expect(hasDayPoints(s)).toBe(false);
    const traitor = s.rounds[0].traitors[0];

    const faithfulWin = game.setWinner(s, 'faithful');
    expect(row(faithfulWin, traitor).traitors).toBe(0);
    expect(dayLeaderboard(faithfulWin).filter((r) => r.traitors === TRAITORS_POINTS.faithful)).toHaveLength(3);

    const traitorWin = game.setWinner(s, 'traitors');
    expect(row(traitorWin, traitor).total).toBe(TRAITORS_POINTS.traitor);
    expect(dayLeaderboard(traitorWin)[0].name).toBe(traitor);
  });

  it('adds Americano and King of the Court, live and after they finish', () => {
    let s = game.goHome(withPlayers(['Ana', 'Ben', 'Cal', 'Dee', 'Eli']));
    s = game.startAmericano(game.chooseMode(s, 'americano')).session!;
    s = game.recordMatch(s, 10); // Ana + Ben 10, Cal + Eli 6
    expect(row(s, 'Ana').americano).toBe(10);
    expect(row(s, 'Eli').americano).toBe(6);

    // Leaving it unfinished still counts; starting King of the Court adds on top.
    s = game.goHome(game.returnToSetup(s));
    s = game.setKingOptions(game.chooseMode(s, 'king'), { holdPoints: 3 });
    s = game.startKing(s).session!;
    s = game.recordChallenge(s, 'held');
    expect(row(s, 'Ana')).toMatchObject({ americano: 10, king: 3, total: 13 });

    // Ending the game banks it without double counting.
    s = game.finishKing(s);
    expect(s.king).toBeNull();
    expect(s.results).toHaveLength(1);
    expect(row(s, 'Ana')).toMatchObject({ americano: 10, king: 3, total: 13 });
    expect(dayLeaderboard(s)[0].name).toBe('Ana');
  });

  it('keeps a finished game when a new one is started with different players', () => {
    let s = game.chooseMode(game.goHome(withPlayers(['Ana', 'Ben', 'Cal', 'Dee'])), 'king');
    s = game.recordChallenge(game.startKing(s).session!, 'held');
    s = game.returnToSetup(s);
    s = game.addPlayer(s, 'Eli', 'id4').session!;
    s = game.startKing(s).session!;
    expect(s.king!.log).toEqual([]);
    expect(s.results).toHaveLength(1);
    expect(row(s, 'Ana').king).toBe(5);
  });
});
