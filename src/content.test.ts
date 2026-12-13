/** Checks on the written content: the missions and dares people will actually read on the day. */
import { COURT_DARES, FAITHFUL_MISSIONS, getDare, getFaithfulMission, pickMission, SIDE_DARES } from './missions';
import { seededRandomInt } from './test/seeded';

const LISTS = [
  ['Faithful missions', FAITHFUL_MISSIONS],
  ['on-court dares', COURT_DARES],
  ['off-court dares', SIDE_DARES],
] as const;

describe('mission and dare content', () => {
  it('has the agreed numbers of each', () => {
    expect(FAITHFUL_MISSIONS).toHaveLength(21);
    expect(COURT_DARES).toHaveLength(13);
    expect(SIDE_DARES).toHaveLength(15);
  });

  it.each(LISTS)('%s are well formed', (_, list) => {
    const titles = new Set<string>();
    for (const m of list) {
      expect(m.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(titles.has(m.title)).toBe(false);
      titles.add(m.title);
      expect(m.title.length).toBeLessThanOrEqual(20); // fits one line on the card
      expect(m.text.length).toBeLessThanOrEqual(70); // at most three lines on a small phone
      expect(m.text).toMatch(/^[A-Z"]/);
      expect(m.text).toMatch(/[.!]$/);
      expect(m.text).not.toMatch(/\s{2,}|\s$/);
    }
  });

  it('keeps the changes asked for along the way', () => {
    const text = (id: string) => getDare(id)?.text ?? getFaithfulMission(id)?.text;
    // The easy call-out dares need doing twice.
    expect(text('wrong-score')).toMatch(/^Twice/);
    expect(text('wrong-name')).toMatch(/^Twice/);
    expect(text('foot-fault')).toMatch(/two serves/);
    expect(text('replay')).toMatch(/two points/);
    expect(text('ball-thief')).toBe('Pocket three balls during the game and keep them.');
    expect(text('coach')).toBe('Give two players a tactical tip they actually follow.');
    expect(text('smash-happy')).toBe('Smash as often as possible.');
    // Removed on request.
    for (const gone of ['underarm-serve', 'side-swap', 'score-row', 'hug-it-out']) expect(text(gone)).toBeUndefined();
    // Faithful habits are tendencies, with no "where you can" hedging.
    for (const m of FAITHFUL_MISSIONS) expect(m.text).not.toMatch(/where you can|as much as you can/i);
  });

  it('never deals the same mission or dare twice running, and uses the whole list', () => {
    for (const [, list] of LISTS) {
      const rng = seededRandomInt(list.length);
      const seen = new Set<string>();
      let previous: string | null = null;
      for (let i = 0; i < 400; i++) {
        const m = pickMission(list, previous, rng);
        expect(m.id).not.toBe(previous);
        seen.add(m.id);
        previous = m.id;
      }
      expect(seen.size).toBe(list.length);
    }
  });

  it('looks dares up in the right list only', () => {
    expect(getDare(COURT_DARES[0].id)).toBe(COURT_DARES[0]);
    expect(getDare(SIDE_DARES[0].id)).toBe(SIDE_DARES[0]);
    expect(getDare(FAITHFUL_MISSIONS[0].id)).toBeUndefined();
    expect(getFaithfulMission(COURT_DARES[0].id)).toBeUndefined();
  });
});
