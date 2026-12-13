/**
 * Monkey test: fire long random sequences of valid actions at the game logic,
 * across all three modes, and check after every step that the state is one the
 * app can live with. This is the safety net for combinations nobody thought to
 * write a test for (remove a player mid-Americano, rename after a King game,
 * reset one mode while another is in progress, ...).
 */
import { nextMatchIndex, schedule, standings } from './americano';
import * as game from './game';
import { kingStandings, position } from './king';
import { dayLeaderboard } from './leaderboard';
import { getDare, getFaithfulMission } from './missions';
import type { RandomInt } from './random';
import { parseSession } from './storage';
import { seededRandomInt } from './test/seeded';
import type { Session } from './types';

const NAMES = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jon', 'Kit', 'Lou', 'Constructor', '__proto__'];

type Action = { name: string; run: (s: Session) => Session };

/** Every action that makes sense from the current state. */
function actions(s: Session, rng: RandomInt, nextId: () => string): Action[] {
  const list: Action[] = [];
  const add = (name: string, run: (s: Session) => Session) => list.push({ name, run });
  const pick = <T>(items: readonly T[]) => items[rng(items.length)];
  const ok = (r: game.Result, fallback: Session) => r.session ?? fallback;

  const inSetup = s.phase === 'setup' || s.phase === 'americano-setup' || s.phase === 'king-setup';
  if (inSetup) {
    if (s.players.length < NAMES.length) add('addPlayer', (x) => ok(game.addPlayer(x, pick(NAMES), nextId()), x));
    if (s.players.length > 0) {
      add('removePlayer', (x) => game.removePlayer(x, pick(x.players).id));
      add('renamePlayer', (x) => ok(game.renamePlayer(x, pick(x.players).id, pick(NAMES)), x));
      add('renameCase', (x) => {
        const p = pick(x.players);
        return ok(game.renamePlayer(x, p.id, ` ${p.name.toUpperCase()} `), x);
      });
    }
    add('goHome', game.goHome);
  }

  switch (s.phase) {
    case 'home':
      add('chooseTraitors', (x) => game.chooseMode(x, 'traitors'));
      add('chooseAmericano', (x) => game.chooseMode(x, 'americano'));
      add('chooseKing', (x) => game.chooseMode(x, 'king'));
      add('resetAll', game.resetAll);
      break;
    case 'setup':
      add('setTraitorCount', (x) => game.setTraitorCount(x, 1 + rng(3)));
      add('startRound', (x) => ok(game.startRound(x, rng), x));
      add('startRound', (x) => ok(game.startRound(x, rng), x));
      add('resetTraitors', (x) => game.resetMode(x, 'traitors'));
      break;
    case 'dealing':
      add('markViewed', game.markViewed);
      add('passPhone', game.passPhone);
      add('markAndPass', (x) => game.passPhone(game.markViewed(x)));
      add('markAndPass', (x) => game.passPhone(game.markViewed(x)));
      if (rng(12) === 0) add('abandon', game.returnToSetup);
      break;
    case 'playing':
      add('revealRound', game.revealRound);
      break;
    case 'revealed':
      add('setWinner', (x) => game.setWinner(x, pick(['faithful', 'traitors', null] as const)));
      add('nextRound', (x) => ok(game.startRound(x, rng), x));
      add('winnerThenNext', (x) => ok(game.startRound(game.setWinner(x, pick(['faithful', 'traitors'] as const)), rng), x));
      add('editPlayers', game.returnToSetup);
      break;
    case 'americano-setup':
      add('setAmericanoPoints', (x) => game.setAmericanoPoints(x, pick([12, 16, 20, 24])));
      add('startAmericano', (x) => ok(game.startAmericano(x), x));
      add('startAmericano', (x) => ok(game.startAmericano(x), x));
      add('resetAmericano', (x) => game.resetMode(x, 'americano'));
      break;
    case 'americano':
      add('recordMatch', (x) => game.recordMatch(x, rng(x.americano!.pointsPerMatch + 1)));
      add('recordMatch', (x) => game.recordMatch(x, rng(x.americano!.pointsPerMatch + 1)));
      add('recordMatch', (x) => game.recordMatch(x, rng(x.americano!.pointsPerMatch + 1)));
      add('undoMatch', game.undoMatch);
      add('finishAmericano', game.finishAmericano);
      add('exitAmericano', game.returnToSetup);
      break;
    case 'king-setup':
      add('setKingOptions', (x) => game.setKingOptions(x, { challengeTo: pick([3, 5, 7]), holdPoints: pick([1, 3, 5, 10]) }));
      add('startKing', (x) => ok(game.startKing(x), x));
      add('startKing', (x) => ok(game.startKing(x), x));
      add('resetKing', (x) => game.resetMode(x, 'king'));
      break;
    case 'king':
      add('recordChallenge', (x) => game.recordChallenge(x, pick(['held', 'won'] as const)));
      add('recordChallenge', (x) => game.recordChallenge(x, pick(['held', 'won'] as const)));
      add('recordChallenge', (x) => game.recordChallenge(x, pick(['held', 'won'] as const)));
      add('undoChallenge', game.undoChallenge);
      add('finishKing', game.finishKing);
      add('exitKing', game.returnToSetup);
      break;
  }
  return list;
}

/** Everything that must hold in any reachable state. */
function check(s: Session, trail: string) {
  const where = `after ${trail}`;

  // 1. What the app saves must always be loadable again: otherwise a refresh loses the day.
  const saved = JSON.parse(JSON.stringify(s));
  expect(parseSession(saved), `saved state rejected ${where}`).not.toBeNull();

  // 2. Players: unique ids and unique names (ignoring case and spaces).
  expect(new Set(s.players.map((p) => p.id)).size, where).toBe(s.players.length);
  expect(new Set(s.players.map((p) => game.normaliseName(p.name))).size, where).toBe(s.players.length);
  for (const p of s.players) expect(p.name.trim().length, where).toBeGreaterThan(0);

  // 3. Traitors.
  expect(s.rounds.length, where).toBe(s.completedRounds);
  if (s.phase === 'dealing' || s.phase === 'playing' || s.phase === 'revealed') {
    const c = s.current!;
    expect(c, where).not.toBeNull();
    expect(c.traitorIds.length, where).toBe(Math.min(s.traitorCount, c.traitorIds.length));
    expect(c.traitorIds.length, where).toBeGreaterThanOrEqual(1);
    expect(c.traitorIds.length, where).toBeLessThan(c.order.length);
    expect(new Set(c.traitorIds).size, where).toBe(c.traitorIds.length);
    for (const id of c.traitorIds) expect(c.order, where).toContain(id);
    for (const id of c.order) expect(s.players.some((p) => p.id === id), where).toBe(true);
    expect(getFaithfulMission(c.faithfulMissionId), where).toBeDefined();
    expect(getDare(c.courtDareId), where).toBeDefined();
    // A side dare exactly when somebody has to sit out.
    expect(c.sideDareId !== null, where).toBe(c.order.length > 4);
    if (s.phase === 'dealing') expect(game.currentPlayer(s), where).toBeDefined();
    expect(game.traitorNames(s).length, where).toBe(c.traitorIds.length);
  } else {
    expect(s.current, where).toBeNull();
  }
  for (const r of s.rounds) {
    expect(r.traitors.length, where).toBeGreaterThanOrEqual(1);
    for (const t of r.traitors) expect(r.players, where).toContain(t);
  }
  for (const h of Object.values(s.history)) {
    expect(h.timesTraitor, where).toBeLessThanOrEqual(h.roundsPlayed);
    expect(Number.isFinite(h.fairShare), where).toBe(true);
  }

  // 4. Americano: the schedule and standings always work for whoever is in it.
  if (s.americano) {
    const a = s.americano;
    expect(a.results.length, where).toBe(schedule(a.playerIds.length).length);
    const table = standings(a);
    expect(table.length, where).toBe(a.playerIds.length);
    const played = a.results.filter((r) => r !== null).length;
    expect(table.reduce((n, r) => n + r.points, 0), where).toBe(played * a.pointsPerMatch * 2);
    // No gaps: matches are recorded in order.
    const next = nextMatchIndex(a);
    a.results.forEach((r, i) => expect(r !== null, where).toBe(next === -1 || i < next));
    for (const id of a.playerIds) expect(s.players.some((p) => p.id === id), `americano player missing ${where}`).toBe(true);
  }
  if (s.phase === 'americano') expect(s.americano, where).not.toBeNull();

  // 5. King of the Court: four different people on court, everyone accounted for.
  if (s.king) {
    const k = s.king;
    const p = position(k);
    const everyone = [...p.kings, ...p.challengers, ...p.waiting];
    expect(new Set(everyone).size, where).toBe(k.order.length);
    expect(everyone.every((id) => typeof id === 'string'), where).toBe(true);
    const holds = k.log.filter((o) => o === 'held').length;
    expect(kingStandings(k).reduce((n, r) => n + r.points, 0), where).toBe(holds * 2 * k.holdPoints);
    for (const id of k.order) expect(s.players.some((x) => x.id === id), `king player missing ${where}`).toBe(true);
  }
  if (s.phase === 'king') expect(s.king, where).not.toBeNull();

  // 6. Leaderboard: never throws, adds up, and never shows a blank or duplicated name.
  const board = dayLeaderboard(s);
  const seen = new Set<string>();
  for (const row of board) {
    expect(row.name.trim().length, `blank leaderboard name ${where}`).toBeGreaterThan(0);
    expect(seen.has(game.normaliseName(row.name)), `duplicate leaderboard row ${row.name} ${where}`).toBe(false);
    seen.add(game.normaliseName(row.name));
    expect(row.total, where).toBe(row.traitors + row.americano + row.king);
    for (const n of [row.traitors, row.americano, row.king]) {
      expect(Number.isInteger(n) && n >= 0, where).toBe(true);
    }
  }
  for (let i = 1; i < board.length; i++) expect(board[i - 1].total, where).toBeGreaterThanOrEqual(board[i].total);
  for (const p of s.players) expect(seen.has(game.normaliseName(p.name)), where).toBe(true);
  for (const result of s.results) {
    for (const score of result.scores) expect(score.name.trim().length, `blank banked name ${where}`).toBeGreaterThan(0);
  }
}

function run(seed: number, steps: number) {
  const rng = seededRandomInt(seed);
  let ids = 0;
  const nextId = () => `p${ids++}`;
  let s = game.createSession();
  const trail: string[] = [];
  check(s, `seed ${seed}: start`);
  for (let i = 0; i < steps; i++) {
    const options = actions(s, rng, nextId);
    const action = options[rng(options.length)];
    trail.push(action.name);
    const before = dayTotal(s);
    s = action.run(s);
    const where = `seed ${seed}, step ${i}: … ${trail.slice(-8).join(' → ')}`;
    check(s, where);
    // Points only ever go down when the host undoes, resets or changes a recorded winner.
    if (!MAY_LOSE_POINTS.has(action.name)) {
      expect(dayTotal(s), `points vanished after ${where}`).toBeGreaterThanOrEqual(before);
    }
  }
  return s;
}

const MAY_LOSE_POINTS = new Set([
  'undoMatch',
  'undoChallenge',
  'setWinner',
  'winnerThenNext',
  'resetTraitors',
  'resetAmericano',
  'resetKing',
  'resetAll',
]);
const dayTotal = (s: Session) => dayLeaderboard(s).reduce((n, row) => n + row.total, 0);

describe('monkey test', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i))('survives 400 random actions (seed %i)', (seed) => {
    run(seed, 400);
  });

  it('actually reaches every part of the app', () => {
    const phases = new Set<string>();
    let banked = 0;
    let rounds = 0;
    for (let seed = 100; seed < 130; seed++) {
      const rng = seededRandomInt(seed);
      let ids = 0;
      let s = game.createSession();
      for (let i = 0; i < 400; i++) {
        const options = actions(s, rng, () => `p${ids++}`);
        s = options[rng(options.length)].run(s);
        phases.add(s.phase);
        banked = Math.max(banked, s.results.length);
        rounds = Math.max(rounds, s.rounds.length);
      }
    }
    expect([...phases].sort()).toEqual(
      ['americano', 'americano-setup', 'dealing', 'home', 'king', 'king-setup', 'playing', 'revealed', 'setup'].sort(),
    );
    expect(banked).toBeGreaterThan(0);
    expect(rounds).toBeGreaterThan(0);
  });
});
