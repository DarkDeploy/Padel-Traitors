/** Saved-data validation for everything added after the original Traitors game. */
import * as game from './game';
import { loadSession, parseSession, saveSession, STORAGE_KEY } from './storage';
import type { Session } from './types';

function day(): Session {
  let s = game.chooseMode(game.createSession(), 'americano');
  ['Ana', 'Ben', 'Cal', 'Dee', 'Eli'].forEach((name, i) => {
    s = game.addPlayer(s, name, `id${i}`).session!;
  });
  s = game.recordMatch(game.startAmericano(s).session!, 10);
  s = game.chooseMode(game.goHome(game.returnToSetup(s)), 'king');
  s = game.recordChallenge(game.startKing(s).session!, 'held');
  s = game.finishKing(s);
  return game.recordChallenge(game.startKing(s).session!, 'won');
}
const broken = (change: (s: any) => void) => {
  const copy = JSON.parse(JSON.stringify(day()));
  change(copy);
  return parseSession(copy);
};

beforeEach(() => localStorage.clear());

describe('saved data for Americano, King of the Court and results', () => {
  it('round-trips a day with all of them in play', () => {
    const s = day();
    expect(saveSession(s)).toBe(true);
    const loaded = loadSession();
    expect(loaded).toEqual({ status: 'ok', session: s });
  });

  it('accepts the untouched sample', () => {
    expect(broken(() => {})).not.toBeNull();
  });

  it.each<[string, (s: any) => void]>([
    ['americano points per match of zero', (s) => (s.americano.pointsPerMatch = 0)],
    ['americano player who is not in the list', (s) => (s.americano.playerIds[0] = 'ghost')],
    ['americano player listed twice', (s) => (s.americano.playerIds[1] = s.americano.playerIds[0])],
    ['americano results of the wrong length', (s) => s.americano.results.pop()],
    ['americano score above the match total', (s) => (s.americano.results[0] = 99)],
    ['americano score that is not a number', (s) => (s.americano.results[0] = '10')],
    ['missing americano points setting', (s) => delete s.americanoPoints],
    ['king challenge length of zero', (s) => (s.king.challengeTo = 0)],
    ['king hold points missing', (s) => delete s.king.holdPoints],
    ['king player who is not in the list', (s) => (s.king.order[2] = 'ghost')],
    ['king with fewer than four players', (s) => (s.king.order = s.king.order.slice(0, 3))],
    ['king player listed twice', (s) => (s.king.order[1] = s.king.order[0])],
    ['king log with an unknown outcome', (s) => s.king.log.push('draw')],
    ['king phase with no game', (s) => (s.king = null)],
    ['missing king settings', (s) => delete s.kingChallengeTo],
    ['results that are not a list', (s) => (s.results = {})],
    ['a result for an unknown game', (s) => (s.results[0].mode = 'cones')],
    ['a result with negative points', (s) => (s.results[0].scores[0].points = -1)],
    ['a result with a non-text name', (s) => (s.results[0].scores[0].name = 7)],
    ['an unknown phase', (s) => (s.phase = 'tournament')],
    ['the previous data version', (s) => (s.version = 8)],
  ])('rejects %s', (_, change) => {
    expect(broken(change)).toBeNull();
  });

  it('rejects an Americano phase with no Americano', () => {
    const s = JSON.parse(JSON.stringify(day()));
    s.phase = 'americano';
    s.americano = null;
    expect(parseSession(s)).toBeNull();
  });

  it('rejects a round record without its players', () => {
    let s = game.chooseMode(game.createSession(), 'traitors');
    ['Ana', 'Ben', 'Cal'].forEach((name, i) => {
      s = game.addPlayer(s, name, `id${i}`).session!;
    });
    s = game.startRound(s).session!;
    while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
    expect(parseSession(JSON.parse(JSON.stringify(s)))).not.toBeNull();
    const copy = JSON.parse(JSON.stringify(s));
    delete copy.rounds[0].players;
    expect(parseSession(copy)).toBeNull();
  });

  it('treats data from an older version of the app as unreadable rather than crashing', () => {
    for (const version of [1, 2, 5, 8]) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...game.createSession(), version }));
      expect(loadSession()).toEqual({ status: 'corrupt' });
    }
  });
});
