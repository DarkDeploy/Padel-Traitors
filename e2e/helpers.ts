import { chromium, devices, type Browser, type BrowserContext, type CDPSession, type Locator, type Page } from 'playwright';
import * as game from '../src/game';
import { STORAGE_KEY } from '../src/storage';
import type { Session } from '../src/types';

export const PORT = 4390;
export const BASE_URL = `http://localhost:${PORT}/`;

/**
 * Phones the group is likely to be holding, smallest first. The first is the
 * original 320×568 iPhone SE; the second is a current iPhone SE in Safari with
 * its toolbars showing, which leaves an even shorter page.
 */
export const PHONES = ['iPhone SE', 'iPhone SE (2022) in Safari', 'Galaxy S9+', 'iPhone 13', 'Pixel 5', 'iPhone 13 Pro Max'] as const;
const CUSTOM_DEVICES: Record<string, (typeof devices)[string]> = {
  'iPhone SE (2022) in Safari': {
    userAgent: devices['iPhone 13'].userAgent,
    viewport: { width: 375, height: 548 },
    screen: { width: 375, height: 667 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    defaultBrowserType: 'webkit',
  },
  // A folding phone's cover screen; also roughly what a normal phone has left
  // once the browser's text size is turned up to 140%.
  'Narrow phone (280px)': {
    userAgent: devices['Pixel 5'].userAgent,
    viewport: { width: 280, height: 653 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    defaultBrowserType: 'chromium',
  },
};
const deviceFor = (name: string) => CUSTOM_DEVICES[name] ?? devices[name];
export const SEVEN = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'];
/** The longest names the app allows, to stress every layout. */
export const LONG_NAMES = [
  'Maximilian-Alexander III',
  'Wolfeschlegelsteinhausen',
  'Bartholomew Fitzwilliam',
  'Persephone Montgomery-Lee',
  'Christopher Hollingsworth',
  'Evangeline Featherstone',
  'Sebastian Worthington Jr',
].map((n) => n.slice(0, game.MAX_NAME_LENGTH));

let browser: Browser | undefined;
export async function getBrowser(): Promise<Browser> {
  browser ??= await chromium.launch();
  return browser;
}
export async function closeBrowser() {
  await browser?.close();
  browser = undefined;
}

export interface App {
  page: Page;
  context: BrowserContext;
  /** Uncaught errors and console errors seen so far: should stay empty. */
  problems: string[];
  close: () => Promise<void>;
}

/** Opens the app on an emulated phone. Pass a session to start from saved data. */
export async function openApp(
  device: string = 'iPhone 13',
  options: { session?: Session | string; reducedMotion?: boolean; goto?: boolean } = {},
): Promise<App> {
  const context = await (await getBrowser()).newContext({
    ...deviceFor(device),
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference',
  });
  // The app uses each phone's own system font, which is not the font on the test
  // machine. E2E_FONT="DejaVu Sans" re-runs everything in a much wider font to
  // prove the layouts have room to spare.
  if (process.env.E2E_FONT) {
    await context.addInitScript((family) => {
      const add = () => {
        const style = document.createElement('style');
        style.textContent = `:root { --font: '${family}' !important; --display: '${family}' !important; } * { font-family: '${family}' !important; }`;
        document.head.appendChild(style);
      };
      if (document.head) add();
      else document.addEventListener('DOMContentLoaded', add);
    }, process.env.E2E_FONT);
  }
  const page = await context.newPage();
  tapAtHumanSpeed(page);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  if (options.goto !== false) {
    await page.goto(BASE_URL);
    if (options.session !== undefined) {
      await seed(page, options.session);
      await page.reload();
    }
    await page.locator('main').waitFor();
  }
  return { page, context, problems, close: () => context.close() };
}

/**
 * The app ignores taps for about a third of a second after the screen changes, so an
 * accidental double tap can't press what has just appeared. Nobody deliberately
 * taps two different things that fast, so the tests tap at human speed too.
 * (Raw page.mouse and page.touchscreen calls are not slowed: the double-tap
 * tests use those.)
 */
const HUMAN_GAP_MS = 400;
const lastAction = new WeakMap<Page, number>();
function tapAtHumanSpeed(page: Page) {
  const proto = Object.getPrototypeOf(page.locator('html'));
  if (proto.humanPaced) return;
  proto.humanPaced = true;
  for (const method of ['click', 'tap', 'dblclick', 'press'] as const) {
    const original = proto[method];
    proto[method] = async function (this: Locator, ...args: unknown[]) {
      const owner = this.page();
      const since = Date.now() - (lastAction.get(owner) ?? 0);
      if (method !== 'press' && since < HUMAN_GAP_MS) await owner.waitForTimeout(HUMAN_GAP_MS - since);
      try {
        return await original.apply(this, args);
      } finally {
        lastAction.set(owner, Date.now());
      }
    };
  }
}

export async function seed(page: Page, session: Session | string) {
  const raw = typeof session === 'string' ? session : JSON.stringify(session);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [STORAGE_KEY, raw]);
}

export const stored = (page: Page): Promise<Session> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });

export async function addPlayers(page: Page, names: string[]) {
  for (const name of names) {
    await page.locator('#new-player').fill(name);
    await page.locator('#new-player').press('Enter');
  }
  await page.locator('.player').nth(names.length - 1).waitFor();
}

/** The hold-to-view circle, once the short pass-the-phone delay has run out. */
export const holdButton = (page: Page) => page.locator('.hold-btn:not([disabled])');
export const roleCard = (page: Page) => page.locator('.hold-overlay .role-card');

/** Presses and holds (with a mouse pointer), reads the card, lets go. */
export async function holdAndRead(page: Page): Promise<{ text: string; traitor: boolean }> {
  const box = (await holdButton(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await roleCard(page).waitFor();
  const text = (await roleCard(page).innerText()).replace(/\s+/g, ' ');
  const traitor = (await roleCard(page).locator('.role-name').innerText()).toLowerCase() === 'traitor';
  await page.mouse.up();
  await roleCard(page).waitFor({ state: 'detached' });
  return { text, traitor };
}

/** Every remaining player holds to view and passes the phone on. */
export async function dealEveryone(page: Page) {
  const seen: { name: string; text: string; traitor: boolean }[] = [];
  const [from, total] = (await page.locator('.progress').innerText()).split('/').map((part) => Number(part.trim()));
  for (let turn = from; turn <= total; turn++) {
    await page.locator('.progress', { hasText: `${turn} / ${total}` }).waitFor();
    await holdButton(page).waitFor();
    const name = await page.locator('.handover-name').innerText();
    seen.push({ name, ...(await holdAndRead(page)) });
    await button(page, /^Done/).click();
  }
  return seen;
}

export async function revealAll(page: Page) {
  await button(page, 'End round & reveal').click();
  await button(page, 'Reveal').click();
  await button(page, /^Reveal the Traitors?$/).click();
  await button(page, 'Reveal the Faithful mission').click();
}

/** A finger on the screen, via the browser's own touch pipeline. */
export class Finger {
  private constructor(private cdp: CDPSession) {}
  static async on(page: Page) {
    return new Finger(await page.context().newCDPSession(page));
  }
  down(x: number, y: number) {
    return this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  }
  move(x: number, y: number) {
    return this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  up() {
    return this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

export async function centre(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Layout facts about the current screen, measured in the page. */
export function measure(page: Page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const doc = document.scrollingElement!;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
    };
    // Elements poking out of the sides of the screen.
    const offscreen = [...document.querySelectorAll('main *, .dialog *')]
      .filter(visible)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < -1 || r.right > vw + 1;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').slice(0, 30)}"`);
    // Tap targets: every button and input, with its size.
    const targets = [...document.querySelectorAll('button, input')].filter(visible).map((el) => {
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') || (el.textContent ?? '').trim() || (el as HTMLInputElement).placeholder || '';
      return { name, width: Math.round(r.width), height: Math.round(r.height), top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    });
    // Single-line text that has been cut off.
    const clipped = [...document.querySelectorAll('main h1, main h2, main h3, main button, main p, main .label')]
      .filter(visible)
      .filter((el) => el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('player-name'))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').slice(0, 30)}"`);
    return {
      vw,
      vh,
      scrollWidth: doc.scrollWidth,
      scrollHeight: doc.scrollHeight,
      offscreen,
      targets,
      clipped,
    };
  });
}

/** True when two boxes overlap by more than a pixel. */
export function overlaps(a: { left: number; right: number; top: number; bottom: number }, b: typeof a) {
  return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
}

// ── Building saved sessions with the app's own logic, so tests can jump straight to any screen ──

export function sessionWith(names: string[], mode: 'traitors' | 'americano' | 'king' = 'traitors'): Session {
  let s = game.chooseMode(game.createSession(), mode);
  names.forEach((name, i) => {
    s = game.addPlayer(s, name, `id${i}`).session!;
  });
  return s;
}

/** A Traitors deal in progress with chosen missions and Traitors, at the given player's turn. */
export function dealt(
  names: string[],
  options: { traitors: number[]; mission?: string; courtDare?: string; sideDare?: string | null; turn?: number },
): Session {
  let s = sessionWith(names);
  s = game.setTraitorCount(s, options.traitors.length);
  s = game.startRound(s).session!;
  const current = s.current!;
  return {
    ...s,
    current: {
      ...current,
      traitorIds: options.traitors.map((i) => `id${i}`),
      faithfulMissionId: options.mission ?? current.faithfulMissionId,
      courtDareId: options.courtDare ?? current.courtDareId,
      sideDareId: options.sideDare === undefined ? current.sideDareId : options.sideDare,
      revealIndex: options.turn ?? 0,
    },
  };
}

/** Plays a dealt round through to the given phase using the game logic. */
export function advance(s: Session, to: 'playing' | 'revealed'): Session {
  while (s.phase === 'dealing') s = game.passPhone(game.markViewed(s));
  return to === 'revealed' ? game.revealRound(s) : s;
}
