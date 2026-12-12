import { getDare, getFaithfulMission } from './missions';
import { schedule } from './americano';
import type { AmericanoState } from './americano';
import type { KingState } from './king';
import type { CurrentRound, GameResult, PlayerHistory, RoundRecord, Session } from './types';

export const STORAGE_KEY = 'padel-traitors:session';

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; session: Session }
  | { status: 'corrupt' };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

function isHistory(v: unknown): v is PlayerHistory {
  return (
    isObject(v) &&
    isCount(v.timesTraitor) &&
    isCount(v.roundsPlayed) &&
    typeof v.fairShare === 'number' &&
    Number.isFinite(v.fairShare) &&
    v.fairShare >= 0
  );
}

function isRoundRecord(v: unknown): v is RoundRecord {
  if (!isObject(v) || !isCount(v.round) || v.round < 1) return false;
  if (!isString(v.faithfulMissionId) || !getFaithfulMission(v.faithfulMissionId)) return false;
  if (!isString(v.courtDareId) || !getDare(v.courtDareId)) return false;
  if (v.sideDareId !== null && (!isString(v.sideDareId) || !getDare(v.sideDareId))) return false;
  if (!isStringArray(v.players) || !isStringArray(v.traitors) || v.traitors.length < 1) return false;
  return v.winner === null || v.winner === 'faithful' || v.winner === 'traitors';
}

function isAmericano(v: unknown, playerIds: Set<string>): v is AmericanoState {
  if (!isObject(v) || !isCount(v.pointsPerMatch) || v.pointsPerMatch < 1) return false;
  if (!isStringArray(v.playerIds) || !v.playerIds.every((id) => playerIds.has(id))) return false;
  if (new Set(v.playerIds).size !== v.playerIds.length) return false;
  if (!Array.isArray(v.results) || v.results.length !== schedule(v.playerIds.length).length) return false;
  const max = v.pointsPerMatch;
  return v.results.every((r) => r === null || (isCount(r) && r <= max));
}

function isGameResult(v: unknown): v is GameResult {
  if (!isObject(v) || (v.mode !== 'americano' && v.mode !== 'king') || !Array.isArray(v.scores)) return false;
  return v.scores.every((s) => isObject(s) && isString(s.name) && isCount(s.points));
}

function isKing(v: unknown, playerIds: Set<string>): v is KingState {
  if (!isObject(v) || !isCount(v.challengeTo) || v.challengeTo < 1 || !isCount(v.holdPoints) || v.holdPoints < 1) return false;
  if (!isStringArray(v.order) || v.order.length < 4 || !v.order.every((id) => playerIds.has(id))) return false;
  if (new Set(v.order).size !== v.order.length) return false;
  return Array.isArray(v.log) && v.log.every((o) => o === 'held' || o === 'won');
}

function isCurrentRound(v: unknown, playerIds: Set<string>): v is CurrentRound {
  if (!isObject(v)) return false;
  if (!isCount(v.round) || v.round < 1) return false;
  if (!isString(v.faithfulMissionId) || !getFaithfulMission(v.faithfulMissionId)) return false;
  if (!isString(v.courtDareId) || !getDare(v.courtDareId)) return false;
  if (v.sideDareId !== null && (!isString(v.sideDareId) || !getDare(v.sideDareId))) return false;
  if (!isStringArray(v.order) || !isStringArray(v.traitorIds) || !isCount(v.revealIndex)) return false;
  if (typeof v.viewed !== 'boolean') return false;
  if (new Set(v.order).size !== v.order.length || !v.order.every((id) => playerIds.has(id))) return false;
  if (v.traitorIds.length < 1 || v.traitorIds.length >= v.order.length) return false;
  const order = v.order;
  if (new Set(v.traitorIds).size !== v.traitorIds.length || !v.traitorIds.every((id) => order.includes(id))) return false;
  return v.revealIndex <= v.order.length;
}

/** Validates unknown data as a Session. Returns null for anything malformed or from an older version. */
export function parseSession(data: unknown): Session | null {
  if (!isObject(data) || data.version !== 9) return null;
  const { players, history } = data;
  if (!Array.isArray(players)) return null;
  for (const p of players) {
    if (!isObject(p) || !isString(p.id) || !isString(p.name)) return null;
  }
  const ids = new Set(players.map((p) => p.id as string));
  if (ids.size !== players.length) return null;
  const names = new Set(players.map((p) => (p.name as string).trim().toLocaleLowerCase()));
  if (names.size !== players.length) return null;
  if (!isCount(data.traitorCount) || data.traitorCount < 1 || !isCount(data.completedRounds)) return null;
  if (!isObject(history) || !Object.values(history).every(isHistory)) return null;
  if (!isStringArray(data.previousTraitors)) return null;
  for (const id of [data.previousFaithfulMissionId, data.previousCourtDareId, data.previousSideDareId]) {
    if (id !== null && !isString(id)) return null;
  }
  if (!Array.isArray(data.rounds) || !data.rounds.every(isRoundRecord)) return null;
  if (data.rounds.length !== data.completedRounds) return null;

  if (data.americano !== null && !isAmericano(data.americano, ids)) return null;
  if (!isCount(data.americanoPoints) || data.americanoPoints < 1) return null;
  if (data.king !== null && !isKing(data.king, ids)) return null;
  if (!isCount(data.kingChallengeTo) || data.kingChallengeTo < 1) return null;
  if (!isCount(data.kingHoldPoints) || data.kingHoldPoints < 1) return null;
  if (!Array.isArray(data.results) || !data.results.every(isGameResult)) return null;
  const { phase, current } = data;
  if (phase === 'americano' && data.americano === null) return null;
  if (phase === 'king' && data.king === null) return null;
  const outsideTraitors = ['home', 'setup', 'americano-setup', 'americano', 'king-setup', 'king'];
  if (isString(phase) && outsideTraitors.includes(phase)) {
    if (current !== null) return null;
  } else if (phase === 'dealing' || phase === 'playing' || phase === 'revealed') {
    if (!isCurrentRound(current, ids)) return null;
    const done = current.revealIndex === current.order.length;
    if ((phase !== 'dealing') !== done) return null;
  } else {
    return null;
  }

  return data as unknown as Session;
}

export function loadSession(storage: Storage | undefined = safeStorage()): LoadResult {
  if (!storage) return { status: 'empty' };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'empty' };
  }
  if (raw === null) return { status: 'empty' };
  try {
    const session = parseSession(JSON.parse(raw));
    return session ? { status: 'ok', session } : { status: 'corrupt' };
  } catch {
    return { status: 'corrupt' };
  }
}

/** Returns false if the browser refused to store the session (e.g. storage disabled or full). */
export function saveSession(session: Session, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function clearSession(storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing more we can do; the in-memory session is reset regardless.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
