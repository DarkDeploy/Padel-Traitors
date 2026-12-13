/** Bottom sheets: iOS-style dragging, dismissal and the page lock behind them. */
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { button, closeBrowser, Finger, LONG_NAMES, openApp, sessionWith } from './helpers';

afterAll(closeBrowser);

const sheet = (page: Page) => page.locator('.dialog');
async function openHelp(page: Page) {
  await button(page, 'How it works').click();
  await sheet(page).waitFor();
  await page.waitForTimeout(450); // slide-up finished
  const box = (await sheet(page).boundingBox())!;
  const handle = (await page.locator('.sheet-handle').boundingBox())!;
  return { box, x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
}
/** Drags a finger down by `distance` over roughly `ms` milliseconds, then lifts. */
async function drag(page: Page, x: number, y: number, distance: number, ms: number, hold = 0, steps = 12) {
  const finger = await Finger.on(page);
  await finger.down(x, y);
  for (let i = 1; i <= steps; i++) {
    await finger.move(x, y + (distance * i) / steps);
    await page.waitForTimeout(ms / steps);
  }
  if (hold) await page.waitForTimeout(hold);
  await finger.up();
}

describe('bottom sheets', () => {
  it('follows the finger, and springs back from a short slow drag', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { page } = app;
    const { box, x, y } = await openHelp(page);

    const finger = await Finger.on(page);
    await finger.down(x, y);
    await finger.move(x, y + 40);
    await finger.move(x, y + 80);
    await page.waitForTimeout(50);
    const dragged = (await sheet(page).boundingBox())!;
    expect(Math.round(dragged.y - box.y)).toBeGreaterThanOrEqual(70); // it moved with the finger
    await page.waitForTimeout(400); // finger resting: no flick
    await finger.up();
    await page.waitForTimeout(600);
    expect(await sheet(page).count()).toBe(1);
    expect(Math.round((await sheet(page).boundingBox())!.y)).toBe(Math.round(box.y)); // back where it started
    await app.close();
  });

  it('stays open after a slow drag of a few centimetres', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { x, y } = await openHelp(app.page);
    await drag(app.page, x, y, 150, 700, 400);
    await app.page.waitForTimeout(600);
    expect(await sheet(app.page).count()).toBe(1);
    await app.close();
  });

  it('closes on a quick flick down', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { x, y } = await openHelp(app.page);
    await drag(app.page, x, y, 120, 20, 0, 3);
    await sheet(app.page).waitFor({ state: 'detached', timeout: 2000 });
    await app.close();
  });

  it('closes when dragged more than half way down, however slowly', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { box, x, y } = await openHelp(app.page);
    await drag(app.page, x, y, box.height * 0.6, 900, 400);
    await sheet(app.page).waitFor({ state: 'detached', timeout: 2000 });
    await app.close();
  });

  it('resists being dragged upwards', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { page } = app;
    const { box, x, y } = await openHelp(page);
    const finger = await Finger.on(page);
    await finger.down(x, y);
    await finger.move(x, y - 60);
    await finger.move(x, y - 120);
    await page.waitForTimeout(50);
    const lifted = box.y - (await sheet(page).boundingBox())!.y;
    expect(lifted).toBeGreaterThan(0);
    expect(lifted).toBeLessThan(40); // rubber-bands rather than following
    await finger.up();
    await app.close();
  });

  it('closes on a tap outside, and its buttons still work after a drag', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { page } = app;
    await openHelp(page);
    await page.touchscreen.tap(195, 20);
    await sheet(page).waitFor({ state: 'detached', timeout: 2000 });
    await page.waitForTimeout(400); // a person takes a moment before opening it again

    const { x, y } = await openHelp(page);
    await drag(page, x, y, 60, 500, 300); // springs back
    await page.waitForTimeout(600);
    await button(page, 'Got it').tap();
    await sheet(page).waitFor({ state: 'detached', timeout: 2000 });
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('locks the page behind it and puts you back where you were', async () => {
    const twelve = [...LONG_NAMES, 'Ana', 'Ben', 'Cal', 'Dee', 'Eli'];
    const app = await openApp('iPhone SE', { session: sessionWith(twelve) });
    const { page } = app;
    // The setup screen is taller than this phone, so scroll to the bottom for the link.
    await button(page, 'How it works').scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(100);
    await button(page, 'How it works').click();
    await sheet(page).waitFor();
    await page.waitForTimeout(450);
    expect(await page.evaluate(() => getComputedStyle(document.body).position)).toBe('fixed');
    // The sheet sits on the phone's screen, not somewhere down the long page behind it.
    const viewport = page.viewportSize()!;
    const backdrop = (await page.locator('.backdrop').boundingBox())!;
    expect([Math.round(backdrop.y), Math.round(backdrop.height)]).toEqual([0, viewport.height]);
    const box = (await sheet(page).boundingBox())!;
    expect(Math.round(box.y + box.height)).toBe(viewport.height);
    expect(box.y).toBeGreaterThanOrEqual(0);
    // On this small phone the sheet is longer than the screen, so it scrolls inside itself:
    // the title is readable at the top and the button can be reached at the bottom.
    await page.getByRole('heading', { name: 'How it works' }).waitFor();
    expect((await page.getByRole('heading', { name: 'How it works' }).boundingBox())!.y).toBeGreaterThan(0);
    expect(await sheet(page).evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await button(page, 'Got it').scrollIntoViewIfNeeded();
    expect((await button(page, 'Got it').boundingBox())!.y).toBeLessThan(viewport.height);
    await sheet(page).evaluate((el) => el.scrollTo(0, 0));

    // Swiping on the dimmed page behind does not move it.
    const finger = await Finger.on(page);
    await finger.down(160, 60);
    await finger.move(160, 30);
    await finger.move(160, 10);
    await finger.up();
    await page.waitForTimeout(300);

    await button(page, 'Got it').click();
    await sheet(page).waitFor({ state: 'detached' });
    expect(await page.evaluate(() => getComputedStyle(document.body).position)).not.toBe('fixed');
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(2);
    await app.close();
  });

  it('a destructive sheet does nothing unless confirmed', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(LONG_NAMES) });
    const { page } = app;
    await button(page, 'Reset').click();
    await page.getByRole('alertdialog').waitFor();
    await button(page, 'Cancel').click();
    await sheet(page).waitFor({ state: 'detached' });
    expect(await page.locator('.player').count()).toBe(7);
    await app.close();
  });
});
