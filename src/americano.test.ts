import { createAmericano, nextMatchIndex, schedule, standings } from './americano';

describe('americano schedule', () => {
  it.each([4, 5, 6, 7, 8, 9])('with %i players: equal matches, no repeated partners', (n) => {
    const matches = schedule(n);
    expect(matches).toHaveLength(n === 4 ? 3 : n);
    const played = new Array(n).fill(0);
    const partnerships = new Set<string>();
    for (const m of matches) {
      const on = [...m.a, ...m.b];
      expect(new Set([...on, ...m.out]).size).toBe(n);
      for (const p of on) played[p]++;
      for (const pair of [m.a, m.b]) {
        const key = [...pair].sort().join('-');
        expect(partnerships.has(key)).toBe(false);
        partnerships.add(key);
      }
    }
    expect(new Set(played).size).toBe(1);
  });

  it('never sits anyone out twice in a row with up to seven players', () => {
    for (const n of [5, 6, 7]) {
      const matches = schedule(n);
      for (let i = 1; i < matches.length; i++) {
        for (const p of matches[i].out) expect(matches[i - 1].out).not.toContain(p);
      }
    }
  });

  it('matches the seven-player table', () => {
    const m = schedule(7)[0];
    expect(m).toEqual({ a: [0, 1], b: [3, 5], out: [2, 4, 6] });
  });
});

describe('standings', () => {
  it('banks points for both pairs and sorts by total', () => {
    const s = createAmericano(['a', 'b', 'c', 'd', 'e'], 16);
    expect(nextMatchIndex(s)).toBe(0);
    s.results[0] = 10; // a+b 10, c+e 6
    const table = standings(s);
    expect(table[0]).toEqual({ id: 'a', points: 10, played: 1 });
    expect(table.find((t) => t.id === 'c')).toEqual({ id: 'c', points: 6, played: 1 });
    expect(table.find((t) => t.id === 'd')).toEqual({ id: 'd', points: 0, played: 0 });
    expect(nextMatchIndex(s)).toBe(1);
  });
});
