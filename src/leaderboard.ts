import { standings } from './americano';
import { kingStandings } from './king';
import type { Session } from './types';

/** Day points for a Traitors round: Traitor wins are rarer, so they are worth more. */
export const TRAITORS_POINTS = { faithful: 5, traitor: 10 };

export interface DayRow {
  name: string;
  traitors: number;
  americano: number;
  king: number;
  total: number;
}

const key = (name: string) => name.trim().toLocaleLowerCase();

/**
 * Everything played today, added up per player: Traitors rounds with a
 * recorded winner, finished Americano and King of the Court games, and
 * whatever has been scored so far in games still in progress.
 */
export function dayLeaderboard(session: Session): DayRow[] {
  const rows = new Map<string, DayRow>();
  const row = (name: string) => {
    const k = key(name);
    if (!rows.has(k)) rows.set(k, { name, traitors: 0, americano: 0, king: 0, total: 0 });
    return rows.get(k)!;
  };
  const nameOf = (id: string) => session.players.find((p) => p.id === id)?.name;
  for (const p of session.players) row(p.name);

  for (const round of session.rounds) {
    if (!round.winner) continue;
    const traitors = new Set(round.traitors.map(key));
    for (const name of round.players) {
      const isTraitor = traitors.has(key(name));
      if (round.winner === 'traitors' && isTraitor) row(name).traitors += TRAITORS_POINTS.traitor;
      if (round.winner === 'faithful' && !isTraitor) row(name).traitors += TRAITORS_POINTS.faithful;
    }
  }

  for (const result of session.results) {
    for (const s of result.scores) row(s.name)[result.mode] += s.points;
  }
  if (session.americano) {
    for (const s of standings(session.americano)) {
      const name = nameOf(s.id);
      if (name) row(name).americano += s.points;
    }
  }
  if (session.king) {
    for (const s of kingStandings(session.king)) {
      const name = nameOf(s.id);
      if (name) row(name).king += s.points;
    }
  }

  for (const r of rows.values()) r.total = r.traitors + r.americano + r.king;
  return [...rows.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export const hasDayPoints = (session: Session) => dayLeaderboard(session).some((r) => r.total > 0);
