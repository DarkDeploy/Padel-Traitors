/**
 * Things that only happen with real people holding a real phone: clumsy double
 * taps, a second finger on the screen, a call coming in mid-hold, unusual names,
 * the phone turned on its side.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import * as game from '../src/game';
import { COURT_DARES, SIDE_DARES } from '../src/missions';
import type { Session } from '../src/types';
import {
  addPlayers,
  advance,
  button,
  centre,
  closeBrowser,
  dealEveryone,
  dealt,
  holdAndRead,
  holdButton,
  LONG_NAMES,
  openApp,
  revealAll,
  roleCard,
  seed,
  SEVEN,
  sessionWith,
  stored,
} from './helpers';

afterAll(closeBrowser);

describe('typing names', () => {
  it('never makes an iPhone zoom in: every text box uses 16px text or larger', async () => {
    // iOS Safari zooms the whole page when you tap a text box with smaller text, and does not zoom back.
    const app = await openApp('iPhone 13');
    const { page } = app;
    for (const mode of ['traitors', 'americano', 'king'] as const) {
      await seed(page, sessionWith(SEVEN, mode));
      await page.reload();
      await page.locator('#new-player').waitFor();
      await page.locator('.player-name').first().click(); // opens the rename box
      const sizes = await page.locator('input').evaluateAll((inputs) => inputs.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(sizes.length, mode).toBe(2);
      for (const size of sizes) expect(size, `text box on ${mode} setup`).toBeGreaterThanOrEqual(16);
    }
    await app.close();
  });

  it('accepts accents, emoji, apostrophes and other alphabets, and shows them exactly as typed', async () => {
    const names = ['José', "O'Brien", 'Zoë 🎾', '<b>Bob</b>', 'عمر', 'Ng'];
    const app = await openApp('iPhone 13', { session: sessionWith([]) });
    const { page } = app;
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await addPlayers(page, names);
    expect(await page.locator('.player-name').allInnerTexts()).toEqual(names);
    expect(await page.locator('main b').count()).toBe(0); // typed HTML stays text

    // The same name again, however it is capitalised or spaced, is refused.
    await page.locator('#new-player').fill('  JOSÉ ');
    await page.locator('#new-player').press('Enter');
    expect(await page.locator('.player').count()).toBe(names.length);

    await page.reload();
    expect(await page.locator('.player-name').allInnerTexts()).toEqual(names);

    // Deal a round: the names appear on the handover screens and cards untouched.
    await button(page, 'Start Game').click();
    const seen: string[] = [];
    for (let turn = 0; turn < names.length; turn++) {
      await holdButton(page).waitFor();
      seen.push((await page.locator('.handover-name').textContent())!);
      const card = await holdAndRead(page);
      if (card.traitor && /Fellow Traitor/.test(card.text)) {
        expect(names.some((n) => card.text.includes(n)), card.text).toBe(true);
      }
      await button(page, /^Done/).click();
    }
    expect([...seen].sort()).toEqual([...names].sort());
    expect(dialogs).toEqual([]);
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('cuts a name off at the limit instead of letting it break the layout', async () => {
    const app = await openApp('iPhone SE', { session: sessionWith([]) });
    const { page } = app;
    await page.locator('#new-player').pressSequentially('W'.repeat(40));
    await page.locator('#new-player').press('Enter');
    const saved = (await stored(page)).players[0].name;
    expect(saved).toBe('W'.repeat(24));
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(320);
    await app.close();
  });
});

describe('clumsy fingers', () => {
  /** A real double tap: two touches on the same spot, a fraction of a second apart. */
  async function doubleTap(page: Page, name: string | RegExp, gapMs: number) {
    const target = page.getByRole('button', { name, exact: typeof name === 'string' }).first();
    await target.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500); // the screen has settled; this is a deliberate first tap
    const at = await centre(target);
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(gapMs);
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(450);
  }
  const played = (s: Session) =>
    [s.phase, s.rounds.length, s.rounds.map((r) => r.winner ?? '-').join(''), s.americano?.results.filter((r) => r !== null).length ?? 'none', s.king?.log.length ?? 'none', s.players.length].join(' ');

  const revealed = advance(dealt(SEVEN, { traitors: [0, 1] }), 'revealed');
  const afterRound = game.returnToSetup(game.setWinner(revealed, 'faithful'));
  const americano = game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 12);
  const king = game.recordChallenge(game.startKing(sessionWith(SEVEN, 'king')).session!, 'held');

  // [what is double-tapped, the saved game, taps to get there, the button, what must be saved afterwards]
  const cases: [string, Session, (string | RegExp)[], string | RegExp, (before: Session) => string][] = [
    ['Reset all games', game.goHome(afterRound), [], 'Reset all games', played],
    ['Reset in Traitors', afterRound, [], /^Reset/, played],
    ['Reset in Americano', game.returnToSetup(americano), [], /^Reset/, played],
    ['Reset in King of the Court', game.returnToSetup(king), [], /^Reset/, played],
    ['End round & reveal', advance(dealt(SEVEN, { traitors: [0, 1] }), 'playing'), [], 'End round & reveal', played],
    ['Next Game', revealed, [/^Reveal the Traitors?$/, 'Reveal the Faithful mission'], 'Next Game', played],
    ['Edit players', revealed, [/^Reveal the Traitors?$/, 'Reveal the Faithful mission'], 'Edit players', played],
    ['End game', king, [], 'End game', played],
    ['Save match', americano, [], 'Save match', (s) => played(game.recordMatch(s, 8))],
    ['Kings held', king, [], 'Kings held', (s) => played(game.recordChallenge(s, 'held'))],
    ['Challengers won', king, [], 'Challengers won', (s) => played(game.recordChallenge(s, 'won'))],
    ['Remove a player', sessionWith(SEVEN), [], 'Remove Ana', (s) => played(game.removePlayer(s, s.players[0].id))],
    ['Start Game', sessionWith(SEVEN), [], 'Start Game', (s) => played(game.startRound(s).session!)],
  ];

  it.each(['iPhone SE', 'iPhone 13'])('a double tap never does two things on %s', async (device) => {
    const app = await openApp(device);
    const { page } = app;
    const wrong: string[] = [];
    for (const gap of [90, 180, 260]) {
      for (const [what, session, taps, target, expected] of cases) {
        await seed(page, session);
        await page.reload();
        await page.locator('main').waitFor();
        for (const t of taps) await button(page, t).click();
        const before = await stored(page);
        await doubleTap(page, target, gap);
        const after = played(await stored(page));
        if (after !== expected(before)) wrong.push(`${what} (${gap}ms apart): saved "${after}", expected "${expected(before)}"`);
      }
    }
    expect(wrong).toEqual([]);
    expect(app.problems).toEqual([]);
    await app.close();
  }, 240_000);

  it('a double tap on a reveal button shows one stage, not two', async () => {
    const app = await openApp('iPhone SE', { session: revealed });
    const { page } = app;
    await doubleTap(page, /^Reveal the Traitors?$/, 150);
    await button(page, 'Reveal the Faithful mission').waitFor();
    expect(await button(page, 'Next Game').count()).toBe(0);
    await doubleTap(page, 'Reveal the Faithful mission', 150);
    await button(page, 'Next Game').waitFor();
    expect(await page.locator('.dialog').count()).toBe(0);
    await app.close();
  });

  it('deliberate taps are never lost: a quick but human run through a whole round', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(SEVEN) });
    const { page } = app;
    await button(page, 'Start Game').click();
    await dealEveryone(page);
    await revealAll(page);
    await button(page, 'Next Game').click();
    await button(page, /Faithful/).click();
    await page.locator('.handover-name').waitFor();
    const s = await stored(page);
    expect(s.rounds[0].winner).toBe('faithful');
    expect(s.phase).toBe('dealing');
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('a second finger on the screen does not hide or stick the card', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [0, 1] }) });
    const { page } = app;
    await holdButton(page).waitFor();
    const at = await centre(holdButton(page));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number; id: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });

    const first = { ...at, id: 1 };
    const second = { x: 60, y: 120, id: 2 };
    await touch('touchStart', [first]);
    await roleCard(page).waitFor();
    // A thumb from the other hand lands on the screen, then lifts: the card stays.
    await touch('touchStart', [first, second]);
    await page.waitForTimeout(150);
    expect(await roleCard(page).count()).toBe(1);
    await touch('touchMove', [first]); // only the holding finger is left
    await page.waitForTimeout(150);
    expect(await roleCard(page).count()).toBe(1);
    // Lifting the holding finger hides it.
    await touch('touchEnd', []);
    await roleCard(page).waitFor({ state: 'detached' });
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('hides the card when the phone interrupts the touch (a call, a system swipe), and works again after', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [0, 1] }) });
    const { page } = app;
    await holdButton(page).waitFor();
    const at = await centre(holdButton(page));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await roleCard(page).waitFor();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await roleCard(page).waitFor({ state: 'detached' });

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await roleCard(page).waitFor();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await roleCard(page).waitFor({ state: 'detached' });
    await button(page, /^Done/).click();
    await page.locator('.progress', { hasText: '2 / 7' }).waitFor();
    expect(app.problems).toEqual([]);
    await app.close();
  });
});

describe('phone on its side', () => {
  const longest = (list: readonly { id: string; title: string; text: string }[]) =>
    [...list].sort((a, b) => b.text.length + b.title.length - (a.text.length + a.title.length))[0].id;

  it.each(['iPhone SE landscape', 'iPhone 13 landscape'])('the longest Traitor card is still readable on %s', async (device) => {
    const session = dealt(LONG_NAMES, { traitors: [0, 1, 2], courtDare: longest(COURT_DARES), sideDare: longest(SIDE_DARES) });
    const app = await openApp(device, { session });
    const { page } = app;
    await holdButton(page).waitFor();
    await holdButton(page).scrollIntoViewIfNeeded();
    const at = await centre(holdButton(page));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await roleCard(page).waitFor();
    await page.waitForTimeout(350);
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const card = document.querySelector('.hold-overlay .role-card') as HTMLElement;
      const c = card.getBoundingClientRect();
      if (c.top < 0 || c.bottom > vh + 0.5) out.push(`card runs off the screen: ${Math.round(c.top)} to ${Math.round(c.bottom)} of ${vh}`);
      if (c.left < 0 || c.right > vw + 0.5) out.push(`card is wider than the screen`);
      const scale = c.width / card.offsetWidth;
      for (const el of card.querySelectorAll('h2, h3, p')) {
        const size = parseFloat(getComputedStyle(el).fontSize) * scale;
        if (size < (el.classList.contains('label') ? 9 : 12)) out.push(`"${(el.textContent ?? '').slice(0, 30)}" is too small to read (${size.toFixed(1)}px)`);
      }
      return out;
    });
    await page.mouse.up();
    expect(problems).toEqual([]);
    await app.close();
  });

  it('turning the phone mid-game keeps your place and re-fits the screen', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [0, 1], turn: 3 }) });
    const { page } = app;
    await page.locator('.handover-name', { hasText: 'Dee' }).waitFor();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    expect(await page.locator('.handover-name').textContent()).toBe('Dee');
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(844);
    await holdButton(page).scrollIntoViewIfNeeded();
    const card = await holdAndRead(page);
    expect(card.text.length).toBeGreaterThan(20);
    await page.setViewportSize({ width: 390, height: 664 });
    await button(page, /^Done/).click();
    await page.locator('.handover-name', { hasText: 'Eli' }).waitFor();
    expect(app.problems).toEqual([]);
    await app.close();
  });
});
