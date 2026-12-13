/**
 * A gremlin let loose on the real app: hundreds of random taps, holds, double
 * taps, names, sheet drags and refreshes on a phone, some at human speed and
 * some frantic. Whatever it does, after every step the app must still be
 * standing: no errors, nothing saved that will not load, no role card left on
 * show, no sheet stuck open, no page wider than the phone.
 */
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import * as game from '../src/game';
import { parseSession, STORAGE_KEY } from '../src/storage';
import type { Session } from '../src/types';
import { advance, closeBrowser, dealt, LONG_NAMES, openApp, SEVEN, sessionWith } from './helpers';

const seen = new Set<string>();
afterAll(async () => {
  await closeBrowser();
  // Between them the gremlins must have wandered through all three games, not sat on the home screen.
  const visited = [...seen].join(' | ');
  for (const place of ['Padel', 'Padel Traitors', 'Padel Americano', 'King of the Court', 'Match ', 'Challenge ', 'Who won?', 'How it works']) {
    expect(visited, `the gremlins never reached "${place}"`).toContain(place);
  }
  // The leaderboard's title names whoever is in front.
  expect(visited, 'the gremlins never reached the leaderboard').toMatch(/ leads?( \||$)|Leaderboard/);
});

/** Small seeded random number generator, so a failing run can be replayed. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = [...SEVEN, ...LONG_NAMES, 'Zoë 🎾', "O'Brien", 'ana', 'Hal', 'Ivy', 'Jo', '  Kit  ', '', 'x'.repeat(30)];

function starts(): Record<string, Session> {
  const revealed = advance(dealt(SEVEN, { traitors: [0, 1] }), 'revealed');
  let busy = game.returnToSetup(game.setWinner(revealed, 'traitors'));
  busy = game.chooseMode(game.goHome(busy), 'americano');
  busy = game.returnToSetup(game.recordMatch(game.startAmericano(busy).session!, 12));
  busy = game.chooseMode(game.goHome(busy), 'king');
  busy = game.goHome(game.returnToSetup(game.recordChallenge(game.startKing(busy).session!, 'held')));
  return {
    'a fresh phone': game.createSession(),
    'seven players ready': sessionWith(SEVEN),
    'the middle of a deal': dealt(LONG_NAMES, { traitors: [0, 1], turn: 5 }),
    'a round being played': advance(dealt(SEVEN, { traitors: [2, 5] }), 'playing'),
    'the reveal': revealed,
    'an Americano under way': game.recordMatch(game.startAmericano(sessionWith(SEVEN, 'americano')).session!, 9),
    'a King of the Court under way': game.recordChallenge(game.startKing(sessionWith(LONG_NAMES, 'king')).session!, 'won'),
    'a busy day on the home screen': busy,
  };
}

async function checkStillStanding(page: Page, holding = false): Promise<string[]> {
  const wrong: string[] = [];
  const facts = await page.evaluate((key) => {
    const text = (sel: string) => (document.querySelector(sel)?.textContent ?? '').trim();
    return {
      raw: localStorage.getItem(key),
      main: document.querySelectorAll('main').length,
      heading: text('main h1'),
      sheet: text('.dialog h2'),
      sheets: document.querySelectorAll('.dialog').length,
      cards: document.querySelectorAll('.hold-overlay').length,
      bodyLocked: document.body.style.position === 'fixed',
      width: document.scrollingElement!.scrollWidth,
      vw: window.innerWidth,
      corrupt: document.body.textContent!.includes("Saved game couldn't be loaded"),
    };
  }, STORAGE_KEY);
  if (facts.heading) seen.add(facts.heading);
  if (facts.sheet) seen.add(facts.sheet);
  if (facts.main !== 1) wrong.push(`expected one screen, found ${facts.main}`);
  if (facts.corrupt) wrong.push('the "Saved game couldn\'t be loaded" screen appeared');
  if (facts.sheets > 1) wrong.push(`${facts.sheets} sheets open at once`);
  if (!holding && facts.cards > 0) wrong.push('a role card is on show with no finger on the screen');
  if (facts.sheets === 0 && facts.bodyLocked) wrong.push('the page is still scroll-locked with no sheet open');
  if (facts.width > facts.vw) wrong.push(`page is ${facts.width}px wide on a ${facts.vw}px screen`);
  if (facts.raw !== null) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(facts.raw);
    } catch {
      wrong.push('saved data is not valid JSON');
    }
    if (parsed !== null && parseSession(parsed) === null) wrong.push(`saved data would not load: ${facts.raw.slice(0, 300)}`);
  }
  return wrong;
}

async function gremlin(seed: number, device: string, start: string, frantic: boolean, steps: number) {
  const random = rng(seed);
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const app = await openApp(device, { session: starts()[start] });
  const { page } = app;
  page.setDefaultTimeout(4000);
  const log: string[] = [];
  const size = page.viewportSize()!;

  /** The buttons a finger could actually reach right now. */
  const reachable = async () => {
    const scope = (await page.locator('.dialog').count()) ? '.dialog' : 'main';
    return page.locator(`${scope} button:visible:not([disabled])`);
  };
  const tapRaw = async (x: number, y: number) => {
    if (x >= 0 && y >= 0 && x < size.width && y < size.height) await page.touchscreen.tap(x, y);
  };

  for (let step = 1; step <= steps; step++) {
    const roll = random();
    let did = '';
    try {
      const buttons = await reachable();
      const count = await buttons.count();
      if (roll < 0.06) {
        did = 'refresh';
        await page.reload();
        await page.locator('main').waitFor();
      } else if (roll < 0.16 && (await page.locator('#new-player:visible').count()) && !(await page.locator('.dialog').count())) {
        const name = pick(NAMES);
        did = `type "${name}"`;
        await page.locator('#new-player').fill(name.slice(0, 24));
        await page.locator('#new-player').press('Enter');
      } else if (roll < 0.2) {
        const x = Math.floor(random() * size.width);
        const y = Math.floor(random() * size.height);
        did = `tap the screen at ${x},${y}`;
        await tapRaw(x, y);
      } else if (roll < 0.24 && (await page.locator('.sheet-handle:visible').count())) {
        did = 'drag the sheet down';
        const box = (await page.locator('.sheet-handle').boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y + 200 + random() * 300, { steps: 4 });
        await page.mouse.up();
      } else if (roll < 0.27) {
        did = 'press Escape';
        await page.keyboard.press('Escape');
      } else if (count > 0) {
        // Lean towards the main action so the gremlin gets deep into games, not just back to the menu.
        const main = page.locator('main .btn-primary:visible:not([disabled]), main .btn-traitor:visible:not([disabled]), main .hold-btn:visible:not([disabled]), .dialog .btn:visible:not([disabled])');
        const useMain = random() < 0.55 && (await main.count()) > 0 && (await page.locator('.dialog').count()) === (await page.locator('.dialog .btn').count() ? 1 : 0);
        const pool = useMain ? main : buttons;
        const target = pool.nth(Math.floor(random() * (await pool.count())));
        const label = ((await target.getAttribute('aria-label')) ?? (await target.innerText())).replace(/\s+/g, ' ').slice(0, 30);
        const isHold = ((await target.getAttribute('class')) ?? '').includes('hold-btn');
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        if (!box) continue;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        if (isHold) {
          did = 'hold to view';
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.waitForTimeout(120);
          const during = await checkStillStanding(page, true);
          if (during.length) throw new Error(during.join('; '));
          await page.mouse.move(x + (random() - 0.5) * 200, y + (random() - 0.5) * 300);
          await page.mouse.up();
        } else if (random() < 0.12) {
          did = `double tap "${label}"`;
          await tapRaw(x, y);
          await page.waitForTimeout(60 + random() * 200);
          await tapRaw(x, y);
        } else if (frantic) {
          did = `tap "${label}"`;
          await tapRaw(x, y);
        } else {
          did = `tap "${label}"`;
          await target.click();
        }
      } else {
        did = 'nothing to tap';
      }
    } catch (error) {
      const message = String(error);
      // Buttons vanish under a frantic finger; that is not a failure. Anything the checks flagged is.
      if (!/Timeout|detached|not attached|intercepts pointer events|not visible|Target closed|outside of the viewport/i.test(message)) {
        throw new Error(`seed ${seed}, step ${step} (${did}): ${message}\nlast actions: ${log.slice(-12).join(' → ')}`);
      }
      did += ' (missed)';
    }
    log.push(did);
    await page.waitForTimeout(frantic ? 25 + random() * 60 : 80);
    const wrong = [...(await checkStillStanding(page)), ...app.problems];
    if (wrong.length) {
      throw new Error(`seed ${seed} on ${device} from ${start}, step ${step} (${did}): ${wrong.join('; ')}\nlast actions: ${log.slice(-15).join(' → ')}`);
    }
  }
  await app.close();
}

const RUNS: [number, string, string, boolean][] = [
  [1, 'iPhone SE', 'a fresh phone', false],
  [2, 'iPhone 13', 'seven players ready', false],
  [3, 'Galaxy S9+', 'the middle of a deal', false],
  [4, 'iPhone SE (2022) in Safari', 'a round being played', false],
  [5, 'iPhone 13', 'the reveal', false],
  [6, 'Pixel 5', 'an Americano under way', false],
  [7, 'iPhone SE', 'a King of the Court under way', false],
  [8, 'iPhone 13 Pro Max', 'a busy day on the home screen', false],
  [11, 'iPhone SE', 'seven players ready', true],
  [12, 'iPhone 13', 'the middle of a deal', true],
  [13, 'Galaxy S9+', 'the reveal', true],
  [14, 'iPhone 13', 'an Americano under way', true],
  [15, 'iPhone SE', 'a King of the Court under way', true],
  [16, 'Pixel 5', 'a busy day on the home screen', true],
  [17, 'iPhone 13 landscape', 'a fresh phone', true],
  [18, 'Narrow phone (280px)', 'seven players ready', true],
];

describe.concurrent('gremlins', () => {
  it.concurrent.each(RUNS)('seed %i on %s, starting from %s (frantic: %s)', async (seed, device, start, frantic) => {
    await gremlin(seed, device, start, frantic, frantic ? 400 : 220);
  }, 600_000);
});
