/**
 * King of the Court. Two kings defend against two challengers; everyone else
 * queues. A challenge is a short match (first to a few points). Kings score for
 * every challenge they see off; a successful challenge takes the throne and
 * scores nothing by itself. The host ends the game whenever the group likes.
 *
 * The whole game is the starting order plus a log of outcomes, so undo is just
 * dropping the last entry and replaying.
 */
export type Outcome = 'held' | 'won';

export interface KingState {
  /** Each challenge is a mini-match, first to this many points. The app only records who won it. */
  challengeTo: number;
  /** Points each king banks for seeing off a challenge. */
  holdPoints: number;
  /** Player ids: the first two start as kings, the rest queue in order. */
  order: string[];
  log: Outcome[];
}

export interface KingPosition {
  kings: [string, string];
  challengers: [string, string];
  waiting: string[];
  scores: Record<string, number>;
  /** Most consecutive challenges seen off by one pair. */
  bestReign: { kings: [string, string]; length: number } | null;
}

/**
 * Sends a pair to the back of the queue. With an odd number of non-kings the
 * queue reshuffles partners by itself; with an even number it would keep the
 * same pairs forever, so the pair is split around the last player waiting.
 */
function rejoin(rest: string[], pair: [string, string], split: boolean): string[] {
  if (!split || rest.length < 2) return [...rest, ...pair];
  return [...rest.slice(0, -1), pair[0], rest[rest.length - 1], pair[1]];
}

export function position(state: KingState): KingPosition {
  const { order, holdPoints } = state;
  const split = (order.length - 2) % 2 === 0;
  let kings: [string, string] = [order[0], order[1]];
  let queue = order.slice(2);
  const scores: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  let reign = 0;
  let bestReign: KingPosition['bestReign'] = null;

  for (const outcome of state.log) {
    const challengers: [string, string] = [queue[0], queue[1]];
    const rest = queue.slice(2);
    if (outcome === 'held') {
      for (const k of kings) scores[k] += holdPoints;
      reign++;
      if (!bestReign || reign > bestReign.length) bestReign = { kings, length: reign };
      queue = rejoin(rest, challengers, split);
    } else {
      queue = rejoin(rest, kings, split);
      kings = challengers;
      reign = 0;
    }
  }

  return { kings, challengers: [queue[0], queue[1]], waiting: queue.slice(2), scores, bestReign };
}

/** Player ids sorted by score, best first (starting order breaks ties). */
export function kingStandings(state: KingState): { id: string; points: number }[] {
  const { scores } = position(state);
  return state.order.map((id) => ({ id, points: scores[id] })).sort((a, b) => b.points - a.points);
}

export const createKing = (order: string[], challengeTo: number, holdPoints: number): KingState => ({
  challengeTo,
  holdPoints,
  order,
  log: [],
});
