/**
 * Americano schedule: one court, four on, the rest sitting out. Built cyclically
 * so no partnership repeats and everyone plays the same number of matches
 * (3 matches for four players, otherwise one match per player, four each).
 */
export interface Match {
  /** Player indexes: a vs b, c sitting out. */
  a: [number, number];
  b: [number, number];
  out: number[];
}

export function schedule(n: number): Match[] {
  if (n < 4) return [];
  if (n === 4) {
    return [
      { a: [0, 1], b: [2, 3], out: [] },
      { a: [0, 2], b: [1, 3], out: [] },
      { a: [0, 3], b: [1, 2], out: [] },
    ];
  }
  // Base pattern shifted round the circle each match. Partner pairs have
  // distinct "distances" so they never repeat; for 5–6 players the second
  // pair sits closer so nobody sits out twice in a row.
  const base: [number, number, number, number] = n <= 6 ? [0, 1, 2, 4] : [0, 1, 3, 5];
  return Array.from({ length: n }, (_, i) => {
    const on = base.map((p) => (i + p) % n);
    const out = Array.from({ length: n }, (_, p) => p).filter((p) => !on.includes(p));
    return { a: [on[0], on[1]], b: [on[2], on[3]], out };
  });
}

export interface AmericanoState {
  /** Rally points per match (e.g. 16). */
  pointsPerMatch: number;
  /** Player ids in schedule order, fixed when the Americano starts. */
  playerIds: string[];
  /** Pair A's points for each match, in schedule order; null until played. */
  results: (number | null)[];
}

export function createAmericano(playerIds: string[], pointsPerMatch: number): AmericanoState {
  return { pointsPerMatch, playerIds, results: schedule(playerIds.length).map(() => null) };
}

/** Points banked per player id, plus matches played. */
export function standings(state: AmericanoState): { id: string; points: number; played: number }[] {
  const matches = schedule(state.playerIds.length);
  const totals = new Map(state.playerIds.map((id) => [id, { id, points: 0, played: 0 }]));
  matches.forEach((m, i) => {
    const a = state.results[i];
    if (a === null) return;
    for (const p of m.a) {
      const t = totals.get(state.playerIds[p])!;
      t.points += a;
      t.played++;
    }
    for (const p of m.b) {
      const t = totals.get(state.playerIds[p])!;
      t.points += state.pointsPerMatch - a;
      t.played++;
    }
  });
  return [...totals.values()].sort((x, y) => y.points - x.points || x.played - y.played);
}

export const nextMatchIndex = (state: AmericanoState) => state.results.findIndex((r) => r === null);
