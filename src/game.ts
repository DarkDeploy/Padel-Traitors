import { historyOf, recordRound, selectTraitors, setHistory, validateConfig } from './allocation';
import { createAmericano, nextMatchIndex, standings } from './americano';
import { createKing, kingStandings, type Outcome } from './king';
import { COURT_DARES, FAITHFUL_MISSIONS, pickMission, SIDE_DARES } from './missions';
import { createId, cryptoRandomInt, type RandomInt } from './random';
import type { Mode, Player, Role, Session, Winner } from './types';

export const MAX_NAME_LENGTH = 24;

export function createSession(): Session {
  return {
    version: 9,
    phase: 'home',
    players: [],
    traitorCount: 1,
    completedRounds: 0,
    history: {},
    previousTraitors: [],
    previousFaithfulMissionId: null,
    previousCourtDareId: null,
    previousSideDareId: null,
    rounds: [],
    current: null,
    americano: null,
    americanoPoints: 16,
    king: null,
    kingChallengeTo: 5,
    kingHoldPoints: 5,
    results: [],
  };
}

/** History is keyed by this, so capitalisation and surrounding spaces don't matter. */
export const normaliseName = (name: string) => name.trim().toLocaleLowerCase();

export type Result = { session: Session; error?: undefined } | { session?: undefined; error: string };

function checkName(session: Session, name: string, ignoreId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a name.';
  if (trimmed.length > MAX_NAME_LENGTH) return `Names can be at most ${MAX_NAME_LENGTH} characters.`;
  const key = normaliseName(trimmed);
  if (session.players.some((p) => p.id !== ignoreId && normaliseName(p.name) === key)) {
    return `${trimmed} is already playing.`;
  }
  return null;
}

const SETUP_PHASE = { traitors: 'setup', americano: 'americano-setup', king: 'king-setup' } as const;
const inSetup = (session: Session) => Object.values(SETUP_PHASE).some((phase) => phase === session.phase);

export function addPlayer(session: Session, name: string, id: string = createId()): Result {
  if (!inSetup(session)) return { error: 'Return to setup to change players.' };
  const error = checkName(session, name);
  if (error) return { error };
  return { session: { ...session, players: [...session.players, { id, name: name.trim() }] } };
}

/** True when this (normalised) name appears in Traitor history, a past round or a banked game. */
function hasRecords(session: Session, key: string): boolean {
  const matches = (name: string) => normaliseName(name) === key;
  return (
    historyOf(session.history, key) !== undefined ||
    session.rounds.some((r) => r.players.some(matches)) ||
    session.results.some((r) => r.scores.some((score) => matches(score.name)))
  );
}

/** Renaming carries the player's Traitor history, past rounds and banked scores over to the new name. */
export function renamePlayer(session: Session, id: string, name: string): Result {
  if (!inSetup(session)) return { error: 'Return to setup to change players.' };
  const player = session.players.find((p) => p.id === id);
  if (!player) return { error: 'Player not found.' };
  const error = checkName(session, name, id);
  if (error) return { error };

  const from = normaliseName(player.name);
  const to = normaliseName(name);
  // Records are kept by name. Taking the name of someone who has already played
  // (and since left) would merge two people's scores, so it isn't allowed.
  if (from !== to && hasRecords(session, to)) return { error: `${name.trim()} has already played today.` };
  let { history, previousTraitors } = session;
  if (from !== to) {
    history = { ...history };
    const carried = historyOf(history, from);
    if (carried) setHistory(history, to, carried);
    delete history[from];
    previousTraitors = previousTraitors.map((n) => (n === from ? to : n));
  }
  // Past rounds and banked games are kept by name, so they follow the rename too.
  const display = name.trim();
  const rename = (n: string) => (normaliseName(n) === from ? display : n);
  return {
    session: {
      ...session,
      history,
      previousTraitors,
      players: session.players.map((p) => (p.id === id ? { ...p, name: display } : p)),
      rounds: session.rounds.map((r) => ({ ...r, players: r.players.map(rename), traitors: r.traitors.map(rename) })),
      results: session.results.map((r) => ({
        ...r,
        scores: r.scores.map((score) => ({ ...score, name: rename(score.name) })),
      })),
    },
  };
}

/**
 * Removing a player keeps their history, so re-adding the same name picks it
 * back up. An Americano or King of the Court game they are part of can't carry
 * on without them, so it is banked first, while their name still resolves.
 */
export function removePlayer(session: Session, id: string): Session {
  if (!inSetup(session)) return session;
  let s = session;
  if (s.americano?.playerIds.includes(id)) s = bankAmericano(s);
  if (s.king?.order.includes(id)) s = bankKing(s);
  return { ...s, players: s.players.filter((p) => p.id !== id) };
}

export function setTraitorCount(session: Session, traitorCount: number): Session {
  if (!inSetup(session)) return session;
  return { ...session, traitorCount: Math.max(1, Math.floor(traitorCount)) };
}

export function configError(session: Session): string | null {
  return validateConfig(session.players.length, session.traitorCount);
}

/** Deals a new round (first game or next game). History is only committed once every player has seen their card. */
export function startRound(session: Session, randomInt: RandomInt = cryptoRandomInt): Result {
  if (session.phase === 'dealing') return { error: 'Roles are already being dealt.' };
  const error = configError(session);
  if (error) return { error };

  const order = session.players.map((p) => p.id);
  const keyToId = new Map(session.players.map((p) => [normaliseName(p.name), p.id]));
  const faithfulMission = pickMission(FAITHFUL_MISSIONS, session.previousFaithfulMissionId, randomInt);
  const courtDare = pickMission(COURT_DARES, session.previousCourtDareId, randomInt);
  // Padel is doubles, so with more than four players someone is always sitting out.
  const sideDare = order.length > 4 ? pickMission(SIDE_DARES, session.previousSideDareId, randomInt) : null;
  const traitorKeys = selectTraitors(
    {
      playerIds: [...keyToId.keys()],
      traitorCount: session.traitorCount,
      history: session.history,
      previousTraitorIds: session.previousTraitors,
    },
    randomInt,
  );
  return {
    session: {
      ...session,
      phase: 'dealing',
      current: {
        round: session.completedRounds + 1,
        faithfulMissionId: faithfulMission.id,
        courtDareId: courtDare.id,
        sideDareId: sideDare?.id ?? null,
        order,
        traitorIds: traitorKeys.map((key) => keyToId.get(key)!),
        revealIndex: 0,
        viewed: false,
      },
    },
  };
}

/** The current player has looked at their card. */
export function markViewed(session: Session): Session {
  const { current } = session;
  if (session.phase !== 'dealing' || !current || current.viewed) return session;
  return { ...session, current: { ...current, viewed: true } };
}

/** Hands the phone to the next player; after the last player the round starts. */
export function passPhone(session: Session): Session {
  const { current } = session;
  if (session.phase !== 'dealing' || !current || !current.viewed) return session;
  const revealIndex = current.revealIndex + 1;
  const next = { ...current, viewed: false, revealIndex };
  if (revealIndex < current.order.length) return { ...session, current: next };

  const keyOf = (id: string) => normaliseName(session.players.find((p) => p.id === id)!.name);
  const traitors = current.traitorIds.map(keyOf);
  return {
    ...session,
    phase: 'playing',
    current: next,
    completedRounds: current.round,
    history: recordRound(session.history, current.order.map(keyOf), traitors),
    previousTraitors: traitors,
    previousFaithfulMissionId: current.faithfulMissionId,
    previousCourtDareId: current.courtDareId,
    previousSideDareId: current.sideDareId ?? session.previousSideDareId,
    rounds: [
      ...session.rounds,
      {
        round: current.round,
        faithfulMissionId: current.faithfulMissionId,
        courtDareId: current.courtDareId,
        sideDareId: current.sideDareId,
        players: current.order.map((id) => session.players.find((p) => p.id === id)!.name),
        traitors: current.traitorIds.map((id) => session.players.find((p) => p.id === id)!.name),
        winner: null,
      },
    ],
  };
}

/** Records who won the round just revealed (host's call). Tapping again clears it. */
export function setWinner(session: Session, winner: Winner | null): Session {
  if (session.phase !== 'revealed' || !session.current) return session;
  const round = session.current.round;
  return { ...session, rounds: session.rounds.map((r) => (r.round === round ? { ...r, winner } : r)) };
}

export function scores(session: Session): { faithful: number; traitors: number } {
  let faithful = 0;
  let traitors = 0;
  for (const r of session.rounds) {
    if (r.winner === 'faithful') faithful++;
    if (r.winner === 'traitors') traitors++;
  }
  return { faithful, traitors };
}

/** How many rounds this player has been a Traitor, including the current one. */
export function timesTraitor(session: Session, name: string): number {
  return historyOf(session.history, normaliseName(name))?.timesTraitor ?? 0;
}

/** Ends the round: the missions and the Traitors are shown to everyone. */
export function revealRound(session: Session): Session {
  if (session.phase !== 'playing') return session;
  return { ...session, phase: 'revealed' };
}

/** Back to the mode's setup. An unfinished deal is abandoned and does not count towards history. */
export function returnToSetup(session: Session): Session {
  if (session.phase === 'americano') return { ...session, phase: 'americano-setup' };
  if (session.phase === 'king') return { ...session, phase: 'king-setup' };
  return { ...session, phase: 'setup', current: null };
}

export function goHome(session: Session): Session {
  if (!inSetup(session)) return session;
  return { ...session, phase: 'home' };
}

export function chooseMode(session: Session, mode: Mode): Session {
  if (session.phase !== 'home') return session;
  return { ...session, phase: SETUP_PHASE[mode] };
}

/** Points per match for the next Americano (ignored once one is in progress). */
export function setAmericanoPoints(session: Session, pointsPerMatch: number): Session {
  if (session.phase !== 'americano-setup' || americanoInProgress(session)) return session;
  return { ...bankAmericano(session), americanoPoints: pointsPerMatch };
}

/** Starts (or resumes) an Americano with the current players. */
export function startAmericano(session: Session): Result {
  if (session.phase !== 'americano-setup') return { error: 'Return to setup first.' };
  const pointsPerMatch = session.americanoPoints;
  if (session.players.length < 4) return { error: 'Americano needs at least four players.' };
  const ids = session.players.map((p) => p.id);
  if (americanoResumable(session)) return { session: { ...session, phase: 'americano' } };
  return { session: { ...bankAmericano(session), phase: 'americano', americano: createAmericano(ids, pointsPerMatch) } };
}

/** Records pair A's points for the next unplayed match (pair B gets the rest). */
export function recordMatch(session: Session, pointsA: number): Session {
  const { americano } = session;
  if (session.phase !== 'americano' || !americano) return session;
  const i = nextMatchIndex(americano);
  if (i === -1 || !Number.isInteger(pointsA) || pointsA < 0 || pointsA > americano.pointsPerMatch) return session;
  const results = americano.results.map((r, j) => (j === i ? pointsA : r));
  return { ...session, americano: { ...americano, results } };
}

/** Undoes the last recorded match. */
export function undoMatch(session: Session): Session {
  const { americano } = session;
  if (session.phase !== 'americano' || !americano) return session;
  let i = nextMatchIndex(americano);
  i = i === -1 ? americano.results.length - 1 : i - 1;
  if (i < 0) return session;
  const results = americano.results.map((r, j) => (j === i ? null : r));
  return { ...session, americano: { ...americano, results } };
}

/** Ends the Americano: its scores go to the day's results. */
export function finishAmericano(session: Session): Session {
  if (session.phase !== 'americano') return session;
  return { ...bankAmericano(session), phase: 'americano-setup' };
}

const sameRoster = (session: Session, ids: readonly string[]) =>
  ids.length === session.players.length && ids.every((id) => session.players.some((p) => p.id === id));

/** True when Start would carry on the Americano that is there: same players, matches still to play. */
export function americanoResumable(session: Session): boolean {
  const a = session.americano;
  return !!a && sameRoster(session, a.playerIds) && nextMatchIndex(a) !== -1;
}

/** True when Start would carry on the King of the Court game that is there: same players, something recorded. */
export function kingResumable(session: Session): boolean {
  return kingInProgress(session) && sameRoster(session, session.king!.order);
}

/** True when an Americano has at least one match recorded and matches still to play. */
export function americanoInProgress(session: Session): boolean {
  const a = session.americano;
  return !!a && a.results.some((r) => r !== null) && nextMatchIndex(a) !== -1;
}

export function currentPlayer(session: Session): Player | undefined {
  const id = session.current?.order[session.current.revealIndex];
  return session.players.find((p) => p.id === id);
}

export function roleOf(session: Session, playerId: string): Role {
  return session.current?.traitorIds.includes(playerId) ? 'traitor' : 'faithful';
}

export function traitorNames(session: Session): string[] {
  const ids = session.current?.traitorIds ?? [];
  return session.players.filter((p) => ids.includes(p.id)).map((p) => p.name);
}

/** True when a King of the Court game has at least one challenge played. */
export function kingInProgress(session: Session): boolean {
  return !!session.king && session.king.log.length > 0;
}

/** Moves a played Americano into the day's results and clears it. */
function bankAmericano(session: Session): Session {
  const a = session.americano;
  if (!a || !a.results.some((r) => r !== null)) return { ...session, americano: null };
  const scores = standings(a).map((s) => ({ name: nameOfId(session, s.id), points: s.points }));
  return { ...session, americano: null, results: [...session.results, { mode: 'americano', scores }] };
}

/** Moves a played King of the Court game into the day's results and clears it. */
function bankKing(session: Session): Session {
  if (!kingInProgress(session)) return { ...session, king: null };
  const scores = kingStandings(session.king!).map((s) => ({ name: nameOfId(session, s.id), points: s.points }));
  return { ...session, king: null, results: [...session.results, { mode: 'king', scores }] };
}

const nameOfId = (session: Session, id: string) => session.players.find((p) => p.id === id)?.name ?? '';

/** Settings for the next King of the Court game (ignored once one is in progress). */
export function setKingOptions(session: Session, options: { challengeTo?: number; holdPoints?: number }): Session {
  if (session.phase !== 'king-setup' || kingInProgress(session)) return session;
  return {
    ...session,
    king: null,
    kingChallengeTo: options.challengeTo ?? session.kingChallengeTo,
    kingHoldPoints: options.holdPoints ?? session.kingHoldPoints,
  };
}

/** Starts (or resumes) King of the Court with the current players. */
export function startKing(session: Session): Result {
  if (session.phase !== 'king-setup') return { error: 'Return to setup first.' };
  if (session.players.length < 4) return { error: 'King of the Court needs at least four players.' };
  const ids = session.players.map((p) => p.id);
  if (kingResumable(session)) return { session: { ...session, phase: 'king' } };
  const banked = bankKing(session);
  return {
    session: { ...banked, phase: 'king', king: createKing(ids, session.kingChallengeTo, session.kingHoldPoints) },
  };
}

/** Records who won the current challenge. */
export function recordChallenge(session: Session, outcome: Outcome): Session {
  const { king } = session;
  if (session.phase !== 'king' || !king) return session;
  return { ...session, king: { ...king, log: [...king.log, outcome] } };
}

export function undoChallenge(session: Session): Session {
  const { king } = session;
  if (session.phase !== 'king' || !king || king.log.length === 0) return session;
  return { ...session, king: { ...king, log: king.log.slice(0, -1) } };
}

/** Ends King of the Court: its scores go to the day's results. */
export function finishKing(session: Session): Session {
  if (session.phase !== 'king') return session;
  return { ...bankKing(session), phase: 'king-setup' };
}

/** True when any game has something recorded: used to offer "Reset all" on the home screen. */
export function hasGameData(session: Session): boolean {
  return (
    session.rounds.length > 0 ||
    session.results.length > 0 ||
    session.current !== null ||
    !!session.americano?.results.some((r) => r !== null) ||
    kingInProgress(session)
  );
}

/** Clears one game's rounds, scores and history. Players, settings and the other games are untouched. */
export function resetMode(session: Session, mode: Mode): Session {
  if (!inSetup(session)) return session;
  if (mode === 'americano') {
    return { ...session, americano: null, results: session.results.filter((r) => r.mode !== 'americano') };
  }
  if (mode === 'king') {
    return { ...session, king: null, results: session.results.filter((r) => r.mode !== 'king') };
  }
  return {
    ...session,
    current: null,
    completedRounds: 0,
    history: {},
    previousTraitors: [],
    previousFaithfulMissionId: null,
    previousCourtDareId: null,
    previousSideDareId: null,
    rounds: [],
  };
}

/** Clears every game and the leaderboard. The player list and settings stay. */
export function resetAll(session: Session): Session {
  if (session.phase !== 'home') return session;
  const cleared = (['traitors', 'americano', 'king'] as const).reduce<Session>(
    (s, mode) => resetMode({ ...s, phase: SETUP_PHASE[mode] }, mode),
    session,
  );
  return { ...cleared, phase: 'home' };
}
