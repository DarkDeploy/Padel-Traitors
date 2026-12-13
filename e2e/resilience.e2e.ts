/** What happens when things go wrong: bad saved data, no storage, refreshes anywhere, odd settings. */
import { afterAll, describe, expect, it } from 'vitest';
import * as game from '../src/game';
import { STORAGE_KEY } from '../src/storage';
import {
  addPlayers,
  advance,
  BASE_URL,
  button,
  closeBrowser,
  dealEveryone,
  dealt,
  getBrowser,
  openApp,
  SEVEN,
  sessionWith,
  stored,
} from './helpers';
import { devices } from 'playwright';

afterAll(closeBrowser);

describe('saved data', () => {
  it.each([
    ['gibberish', '{not json'],
    ['an empty object', '{}'],
    ['a list', '[1,2,3]'],
    ['the previous version of the app', JSON.stringify({ ...game.createSession(), version: 8 })],
    ['a much older version', JSON.stringify({ version: 1, phase: 'setup', players: [{ id: 'a', name: 'Ana', active: true }] })],
    ['a session pointing at a mission that no longer exists', JSON.stringify(dealt(SEVEN, { traitors: [0], mission: 'no-such-mission' }))],
  ])('recovers from %s with a clear way forward', async (_, raw) => {
    const app = await openApp('iPhone 13', { session: raw });
    const { page } = app;
    await page.getByRole('heading', { name: "Saved game couldn't be loaded" }).waitFor();
    await button(page, 'Start fresh').click();
    await page.getByRole('heading', { name: 'Padel' }).waitFor();
    // And the fresh start sticks.
    await page.reload();
    await page.getByRole('heading', { name: 'Padel' }).waitFor();
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBeNull();
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('comes back to the right screen after a refresh at every stage', async () => {
    const americano = game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 9);
    const king = game.recordChallenge(game.startKing(sessionWith(SEVEN, 'king')).session!, 'won');
    const stages: [string, ReturnType<typeof sessionWith>, string][] = [
      ['home', game.goHome(sessionWith(SEVEN)), 'Padel'],
      ['Traitors setup', sessionWith(SEVEN), 'Padel Traitors'],
      ['mid-deal', dealt(SEVEN, { traitors: [0, 1], turn: 4 }), 'Eli'],
      ['playing', advance(dealt(SEVEN, { traitors: [0, 1] }), 'playing'), "Everyone's in. Go play."],
      ['reveal', advance(dealt(SEVEN, { traitors: [0, 1] }), 'revealed'), 'The moment of truth'],
      ['Americano setup', sessionWith(SEVEN, 'americano'), 'Padel Americano'],
      ['Americano match', americano, 'Match 2 of 7'],
      ['King setup', sessionWith(SEVEN, 'king'), 'King of the Court'],
      ['King challenge', king, 'Challenge 2'],
    ];
    const app = await openApp('iPhone 13');
    for (const [stage, session, heading] of stages) {
      await app.page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
      await app.page.reload();
      await app.page.getByRole('heading', { level: 1, name: heading, exact: true }).waitFor({ timeout: 5000 });
      // Loading must not rewrite or reshuffle what was saved.
      expect(await stored(app.page), stage).toEqual(JSON.parse(JSON.stringify(session)));
    }
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('still runs a whole round when the browser refuses to save anything', async () => {
    const context = await (await getBrowser()).newContext({ ...devices['iPhone 13'] });
    await context.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('QuotaExceededError');
      };
    });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto(BASE_URL);
    await button(page, /^Traitors/).click();
    await addPlayers(page, SEVEN.slice(0, 4));
    // The host is told the session is not being saved.
    await page.getByText('Not saving on this browser — keep this tab open.').waitFor();
    await button(page, 'Start Game').click();
    expect(await dealEveryone(page)).toHaveLength(4);
    await page.getByRole('heading', { name: "Everyone's in. Go play." }).waitFor();
    expect(problems).toEqual([]);
    await context.close();
  });

  it('never writes a role or mission to the console', async () => {
    const app = await openApp('iPhone 13', { goto: false });
    const logs: string[] = [];
    app.page.on('console', (m) => logs.push(m.text()));
    await app.page.goto(BASE_URL);
    await button(app.page, /^Traitors/).click();
    await addPlayers(app.page, SEVEN);
    await button(app.page, 'Start Game').click();
    await dealEveryone(app.page);
    expect(logs).toEqual([]);
    await app.close();
  });
});

describe('accessibility basics', () => {
  it('honours reduced motion: nothing animates', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [0] }), reducedMotion: true });
    const { page } = app;
    const animating = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('*')]
          .filter((el) => {
            const s = getComputedStyle(el);
            return s.animationName !== 'none' || parseFloat(s.transitionDuration) > 0;
          })
          .map((el) => `${el.tagName.toLowerCase()}.${el.className}`),
      );
    expect(await animating()).toEqual([]);
    await button(page, 'Setup').click();
    await page.getByRole('alertdialog').waitFor();
    expect(await animating()).toEqual([]);
    await app.close();
  });

  it('every control on every main screen has a name a screen reader can say', async () => {
    const app = await openApp('iPhone 13');
    const americano = game.startAmericano(sessionWith(SEVEN, 'americano')).session!;
    const king = game.startKing(sessionWith(SEVEN, 'king')).session!;
    for (const session of [
      game.createSession(),
      sessionWith(SEVEN),
      dealt(SEVEN, { traitors: [0] }),
      advance(dealt(SEVEN, { traitors: [0] }), 'playing'),
      advance(dealt(SEVEN, { traitors: [0] }), 'revealed'),
      sessionWith(SEVEN, 'americano'),
      americano,
      sessionWith(SEVEN, 'king'),
      king,
    ]) {
      await app.page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
      await app.page.reload();
      await app.page.locator('main').waitFor();
      const unnamed = await app.page.evaluate(() =>
        [...document.querySelectorAll('button, input')]
          .filter((el) => {
            const label = el.getAttribute('aria-label') || (el.textContent ?? '').trim();
            const forLabel = el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : '';
            return !label && !forLabel;
          })
          .map((el) => el.outerHTML.slice(0, 80)),
      );
      expect(unnamed, session.phase).toEqual([]);
      // One main heading per screen.
      expect(await app.page.locator('main h1').count(), session.phase).toBe(1);
    }
    await app.close();
  });

  it('text and buttons have enough contrast in all three colour schemes', async () => {
    const app = await openApp('iPhone 13');
    const americano = game.startAmericano(sessionWith(SEVEN, 'americano')).session!;
    const king = game.startKing(sessionWith(SEVEN, 'king')).session!;
    for (const session of [game.createSession(), sessionWith(SEVEN), advance(dealt(SEVEN, { traitors: [0] }), 'playing'), americano, king]) {
      await app.page.evaluate(([k, v]) => localStorage.setItem(k, v), [STORAGE_KEY, JSON.stringify(session)]);
      await app.page.reload();
      await app.page.locator('main').waitFor();
      await app.page.waitForTimeout(500);
      const poor = await app.page.evaluate(() => {
        const parse = (c: string) => c.match(/[\d.]+/g)!.map(Number);
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const background = (el: Element): number[] => {
          for (let node: Element | null = el; node; node = node.parentElement) {
            const s = getComputedStyle(node);
            const [r, g, b, a = 1] = parse(s.backgroundColor);
            if (a > 0.5) return [r, g, b];
            const gradient = s.backgroundImage.match(/rgba?\([^)]+\)/g);
            if (gradient && s.backgroundImage.includes('linear-gradient')) return parse(gradient[gradient.length - 1]);
          }
          return parse(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().replace('#', '').match(/../g)!.map((h) => parseInt(h, 16)).join(','));
        };
        const out: string[] = [];
        for (const el of document.querySelectorAll('main h1, main h2, main p, main span, main button, main li, main output')) {
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
          const r = el.getBoundingClientRect();
          if (!own || !r.width || (el as HTMLButtonElement).disabled) continue;
          const s = getComputedStyle(el);
          if (parseFloat(s.opacity) < 1) continue;
          const fg = parse(s.color).slice(0, 3);
          const bg = background(el);
          const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
          const ratio = (hi + 0.05) / (lo + 0.05);
          const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
          if (ratio < (large ? 3 : 4.5)) out.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent!.trim().slice(0, 25)}" ${ratio.toFixed(2)}:1`);
        }
        return out;
      });
      expect(poor, `contrast on ${session.phase}`).toEqual([]);
    }
    await app.close();
  });
});
