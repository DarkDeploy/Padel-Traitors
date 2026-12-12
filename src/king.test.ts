import { createKing, kingStandings, position, type KingState, type Outcome } from './king';

const play = (n: number, log: Outcome[], holdPoints = 1): ReturnType<typeof position> => {
  const order = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].slice(0, n);
  return position({ ...createKing(order, 5, holdPoints), log });
};

describe('king of the court', () => {
  it('follows the seven-player example', () => {
    expect(play(7, [])).toMatchObject({ kings: ['A', 'B'], challengers: ['C', 'D'], waiting: ['E', 'F', 'G'] });
    expect(play(7, ['held'])).toMatchObject({ kings: ['A', 'B'], challengers: ['E', 'F'], waiting: ['G', 'C', 'D'] });
    const p = play(7, ['held', 'held', 'won']);
    expect(p).toMatchObject({ kings: ['G', 'C'], challengers: ['D', 'E'], waiting: ['F', 'A', 'B'] });
    expect(p.scores).toMatchObject({ A: 2, B: 2, G: 0, C: 0 });
    const q = play(7, ['held', 'held', 'won', 'held']);
    expect(q.scores).toMatchObject({ A: 2, B: 2, G: 1, C: 1 });
    expect(q.challengers).toEqual(['F', 'A']);
  });

  it('only the kings score, and a takeover scores nothing', () => {
    const p = play(5, ['won', 'won', 'won']);
    expect(Object.values(p.scores).every((s) => s === 0)).toBe(true);
  });

  it('banks the configured points for each hold', () => {
    const p = play(5, ['held', 'held', 'won', 'held'], 5);
    expect(p.scores).toMatchObject({ A: 10, B: 10, D: 5, E: 5, C: 0 });
  });

  it.each([5, 6, 7, 8])('with %i players everyone gets a turn and partners change', (n) => {
    const order = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].slice(0, n);
    const state: KingState = createKing(order, 5, 1);
    const goes: Record<string, number> = {};
    const pairs = new Set<string>();
    for (let i = 0; i < 4 * n; i++) {
      const p = position(state);
      for (const c of p.challengers) goes[c] = (goes[c] ?? 0) + 1;
      pairs.add([...p.challengers].sort().join(''));
      expect(new Set([...p.kings, ...p.challengers, ...p.waiting]).size).toBe(n);
      state.log.push('held');
    }
    const counts = order.slice(2).map((id) => goes[id]);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
    expect(pairs.size).toBeGreaterThan(Math.floor((n - 2) / 2));
  });

  it('ranks players and tracks the longest reign', () => {
    const state = { ...createKing(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 5, 3), log: ['held', 'held', 'won', 'held'] as Outcome[] };
    expect(kingStandings(state).slice(0, 3)).toEqual([
      { id: 'A', points: 6 },
      { id: 'B', points: 6 },
      { id: 'C', points: 3 },
    ]);
    expect(position(state).bestReign).toEqual({ kings: ['A', 'B'], length: 2 });
  });
});
