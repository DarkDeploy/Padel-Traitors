/**
 * Every screen, on every phone size, with the longest names: nothing spills off
 * the side, nothing overlaps, buttons are big enough to hit and the main action
 * can be reached.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import * as game from '../src/game';
import type { Session } from '../src/types';
import { advance, closeBrowser, dealt, LONG_NAMES, measure, openApp, overlaps, PHONES, seed, sessionWith } from './helpers';

afterAll(closeBrowser);

/** One saved session per screen of the app, built with the real game logic. */
function screens(names: string[]): Record<string, Session> {
  const home = game.createSession();
  const traitorsSetup = sessionWith(names);
  const dealing = dealt(names, { traitors: [0, 1], turn: 3 });
  const playing = advance(dealt(names, { traitors: [0, 1] }), 'playing');
  const revealed = advance(dealt(names, { traitors: [0, 1] }), 'revealed');

  const americanoSetup = sessionWith(names, 'americano');
  let americano = game.startAmericano(americanoSetup).session!;
  americano = game.recordMatch(game.recordMatch(americano, 16), 3);
  let americanoDone = game.startAmericano(americanoSetup).session!;
  while (americanoDone.americano!.results.includes(null)) americanoDone = game.recordMatch(americanoDone, 9);

  const kingSetup = sessionWith(names, 'king');
  let king = game.startKing(game.setKingOptions(kingSetup, { holdPoints: 10 })).session!;
  for (const outcome of ['held', 'held', 'won', 'held', 'won', 'held', 'held'] as const) king = game.recordChallenge(king, outcome);

  // A busy day for the home screen and leaderboard: results in every game.
  let busy = game.returnToSetup(game.setWinner(revealed, 'traitors'));
  busy = game.chooseMode(game.goHome(busy), 'americano');
  busy = game.returnToSetup(game.recordMatch(game.startAmericano(busy).session!, 12));
  busy = game.chooseMode(game.goHome(busy), 'king');
  busy = game.recordChallenge(game.recordChallenge(game.startKing(busy).session!, 'held'), 'held');
  busy = game.goHome(game.returnToSetup(busy));

  return {
    home,
    'home (busy day)': busy,
    'Traitors setup': traitorsSetup,
    'Traitors setup (after rounds)': game.returnToSetup(game.setWinner(revealed, 'faithful')),
    'handover': dealing,
    'go play': playing,
    'reveal': revealed,
    'Americano setup': americanoSetup,
    'Americano match': americano,
    'Americano final standings': americanoDone,
    'King setup': kingSetup,
    'King challenge': king,
  };
}

/** Taps that open the screens which are not saved state (sheets, the staged reveal, the leaderboard). */
const EXTRA_STEPS: Record<string, { from: string; taps: (string | RegExp)[] }> = {
  'leaderboard': { from: 'home (busy day)', taps: ['Leaderboard'] },
  'reset all sheet': { from: 'home (busy day)', taps: ['Reset all games'] },
  'how it works sheet': { from: 'Traitors setup', taps: ['How it works'] },
  'scores sheet': { from: 'Traitors setup (after rounds)', taps: ['Scores'] },
  'reveal: traitors shown': { from: 'reveal', taps: [/^Reveal the Traitors?$/] },
  'reveal: everything shown': { from: 'reveal', taps: [/^Reveal the Traitors?$/, 'Reveal the Faithful mission'] },
  'who won sheet': { from: 'reveal', taps: [/^Reveal the Traitors?$/, 'Reveal the Faithful mission', 'Next Game'] },
  'end round sheet': { from: 'go play', taps: ['End round & reveal'] },
  'check my role picker': { from: 'go play', taps: ['Check my role'] },
  'abandon deal sheet': { from: 'handover', taps: ['Setup'] },
  'end king game sheet': { from: 'King challenge', taps: ['End game'] },
};

async function show(page: Page, all: Record<string, Session>, name: string) {
  const extra = EXTRA_STEPS[name];
  await seed(page, all[extra ? extra.from : name]);
  await page.reload();
  await page.locator('main').waitFor();
  for (const tap of extra?.taps ?? []) {
    await page.getByRole('button', { name: tap, exact: typeof tap === 'string' }).click();
  }
  await page.waitForTimeout(500); // entrance animations and the sheet slide-up
}

/** Checks one screen and returns a list of plain-English problems. */
async function problemsOn(page: Page, screen: string): Promise<string[]> {
  const m = await measure(page);
  const out: string[] = [];
  // If anything is wider than the phone, mobile browsers zoom the whole page out.
  const expectedWidth = page.viewportSize()!.width;
  if (m.vw !== expectedWidth) out.push(`page is zoomed out: laid out ${m.vw}px wide on a ${expectedWidth}px screen`);
  if (m.scrollWidth > m.vw) out.push(`page scrolls sideways (${m.scrollWidth}px wide on a ${m.vw}px screen)`);
  for (const el of m.offscreen) out.push(`pokes off the side: ${el}`);
  for (const el of m.clipped) out.push(`text cut off: ${el}`);

  for (const t of m.targets) {
    // Apple's guideline is 44pt; allow the small inline text links a little less.
    if (t.height < 40 || t.width < 40) out.push(`tap target too small: "${t.name}" is ${t.width}×${t.height}`);
  }
  for (let i = 0; i < m.targets.length; i++) {
    for (let j = i + 1; j < m.targets.length; j++) {
      const a = m.targets[i];
      const b = m.targets[j];
      // The sheet legitimately sits on top of the screen behind it.
      const sheetOpen = await page.locator('.dialog').count();
      if (!sheetOpen && overlaps(a, b)) out.push(`buttons overlap: "${a.name}" and "${b.name}"`);
    }
  }

  // A sheet must sit wholly on the screen (a long one scrolls inside itself).
  const sheetBox = (await page.locator('.dialog').count()) ? await page.locator('.dialog').boundingBox() : null;
  if (sheetBox && (sheetBox.y < 0 || sheetBox.y + sheetBox.height > m.vh + 1)) {
    out.push(`sheet runs off the screen: ${Math.round(sheetBox.y)} to ${Math.round(sheetBox.y + sheetBox.height)} of ${m.vh}`);
  }

  // The back link must not sit on top of the heading.
  const clash = await page.evaluate(() => {
    const back = document.querySelector('.back-link')?.getBoundingClientRect();
    if (!back) return null;
    for (const el of document.querySelectorAll('main h1, main .label, main .muted')) {
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect(); // the ink, not the full-width box
      if (r.width && text.left < back.right - 1 && back.left < text.right - 1 && text.top < back.bottom - 1 && back.top < text.bottom - 1) {
        return `back link overlaps "${(el.textContent ?? '').slice(0, 30)}"`;
      }
    }
    return null;
  });
  if (clash) out.push(clash);

  // The main action must be reachable: on screen, or the page scrolls to it.
  const primary = page.locator('main .btn-primary, .dialog .btn-primary, .dialog .btn-danger, main .btn-traitor').last();
  if (await primary.count()) {
    await primary.scrollIntoViewIfNeeded();
    const box = await primary.boundingBox();
    if (!box || box.y < 0 || box.y + box.height > m.vh + 1) out.push('main button cannot be brought on screen');
  } else if (!['home', 'home (busy day)', 'leaderboard', 'check my role picker', 'handover'].includes(screen)) {
    out.push('no main button on this screen');
  }
  return out;
}

const ALL_SCREENS = [...Object.keys(screens(['A', 'B', 'C', 'D', 'E'])), ...Object.keys(EXTRA_STEPS)];

describe.concurrent.each(PHONES)('layout on %s', (device) => {
  it.concurrent.each(ALL_SCREENS)('%s is laid out properly with seven long names', async (screen) => {
    const app = await openApp(device);
    await show(app.page, screens(LONG_NAMES), screen);
    expect(await problemsOn(app.page, screen), `${screen} on ${device}`).toEqual([]);
    expect(app.problems).toEqual([]);
    await app.close();
  });
});

describe('layout extremes', () => {
  it('copes with twelve players on the smallest phone', async () => {
    const twelve = [...LONG_NAMES, 'Ana', 'Ben', 'Cal', 'Dee', 'Eli'];
    const app = await openApp('iPhone SE');
    const all = screens(twelve);
    for (const screen of ['Traitors setup', 'handover', 'go play', 'Americano match', 'King challenge', 'leaderboard', 'check my role picker']) {
      await show(app.page, all, screen);
      expect(await problemsOn(app.page, screen), screen).toEqual([]);
    }
    await app.close();
  });

  it('copes with the minimum numbers of players', async () => {
    const app = await openApp('iPhone 13');
    const two = sessionWith(['Al', 'Bo']);
    const all: Record<string, Session> = {
      'two-player handover': game.startRound(two).session!,
      'two-player play': advance(game.startRound(two).session!, 'playing'),
      'four-player Americano': game.startAmericano(sessionWith(['A', 'B', 'C', 'D'], 'americano')).session!,
      'four-player King': game.startKing(sessionWith(['A', 'B', 'C', 'D'], 'king')).session!,
    };
    for (const screen of Object.keys(all)) {
      await seed(app.page, all[screen]);
      await app.page.reload();
      await app.page.locator('main').waitFor();
      await app.page.waitForTimeout(400);
      expect(await problemsOn(app.page, 'handover'), screen).toEqual([]);
    }
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it.each(['iPhone SE landscape', 'iPhone 13 landscape', 'Narrow phone (280px)'])(
    'every screen still works on an awkward screen: %s',
    async (device) => {
      const app = await openApp(device);
      const all = screens(LONG_NAMES);
      const found: string[] = [];
      for (const screen of ALL_SCREENS) {
        await show(app.page, all, screen);
        for (const problem of await problemsOn(app.page, screen)) found.push(`${screen}: ${problem}`);
      }
      expect(found).toEqual([]);
      expect(app.problems).toEqual([]);
      await app.close();
    },
    120_000,
  );

  it('copes with a very long day: 12 players, 25 Traitors rounds, 3 Americanos and 3 King games', async () => {
    const twelve = [...LONG_NAMES, 'Ana', 'Ben', 'Cal', 'Dee', 'Eli'];
    let s = sessionWith(twelve);
    for (let round = 0; round < 25; round++) {
      s = advance(game.startRound(s).session!, 'revealed');
      s = game.returnToSetup(game.setWinner(s, round % 3 ? 'faithful' : 'traitors'));
    }
    for (let n = 0; n < 3; n++) {
      s = game.startAmericano(game.chooseMode(game.goHome(s), 'americano')).session!;
      while (s.americano!.results.includes(null)) s = game.recordMatch(s, (n * 5 + s.americano!.results.indexOf(null)) % 17);
      s = game.finishAmericano(s);
    }
    for (let n = 0; n < 3; n++) {
      s = game.startKing(game.chooseMode(game.goHome(s), 'king')).session!;
      for (let c = 0; c < 60; c++) s = game.recordChallenge(s, c % 3 ? 'held' : 'won');
      s = game.finishKing(s);
    }
    s = game.goHome(s);
    // Phone browsers allow about 5MB of saved data: a huge day must stay far below that.
    expect(JSON.stringify(s).length).toBeLessThan(100_000);

    const app = await openApp('iPhone SE', { session: s });
    const { page } = app;
    await page.getByRole('button', { name: 'Leaderboard', exact: true }).click();
    await page.waitForTimeout(400);
    expect(await problemsOn(page, 'leaderboard')).toEqual([]);
    expect(await page.locator('.standings li').count()).toBe(12);

    // The Scores sheet lists all 25 rounds and scrolls to the last one without leaving the screen.
    await seed(page, game.chooseMode(s, 'traitors'));
    await page.reload();
    await page.getByRole('button', { name: 'Scores', exact: true }).click();
    await page.waitForTimeout(500);
    expect(await problemsOn(page, 'scores sheet')).toEqual([]);
    const rounds = page.locator('.dialog .history li');
    expect(await rounds.count()).toBe(25);
    await rounds.last().scrollIntoViewIfNeeded();
    const last = (await rounds.last().boundingBox())!;
    expect(last.y).toBeGreaterThanOrEqual(0);
    expect(last.y + last.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    // And the app still deals the 26th round.
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: /^Start (Next )?Game$/ }).click();
    await page.locator('.handover-name').waitFor();
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('is usable on a tablet and a desktop window too', async () => {
    for (const device of ['iPad Mini', 'Desktop Chrome']) {
      const app = await openApp(device);
      const all = screens(LONG_NAMES);
      for (const screen of ['home (busy day)', 'Traitors setup', 'reveal: everything shown', 'King challenge', 'how it works sheet']) {
        await show(app.page, all, screen);
        expect(await problemsOn(app.page, screen), `${screen} on ${device}`).toEqual([]);
      }
      await app.close();
    }
  });
});
