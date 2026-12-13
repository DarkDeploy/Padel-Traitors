/** The Traitors deal on a real (emulated) phone: touch, timing, reloads. */
import { afterAll, describe, expect, it } from 'vitest';
import {
  addPlayers,
  BASE_URL,
  button,
  centre,
  closeBrowser,
  dealEveryone,
  dealt,
  Finger,
  holdAndRead,
  holdButton,
  LONG_NAMES,
  openApp,
  revealAll,
  roleCard,
  SEVEN,
  stored,
} from './helpers';

afterAll(closeBrowser);

describe('hold to view, with a real finger', () => {
  it('shows the card only while the finger is down, wherever it wanders', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [2, 5] }) });
    const { page } = app;
    const finger = await Finger.on(page);
    const { x, y } = await centre(holdButton(page));

    expect(await roleCard(page).count()).toBe(0);
    await finger.down(x, y);
    await roleCard(page).waitFor();
    // Nothing to tap behind the card, and no way on yet.
    expect(await button(page, /^Done/).count()).toBe(0);

    // Drag all over the screen, off the circle, down to the bottom edge and back.
    for (const [dx, dy] of [[0, 150], [-150, 300], [120, -250], [-180, 320], [0, 0]]) {
      await finger.move(Math.max(5, x + dx), Math.max(5, Math.min(650, y + dy)));
      expect(await roleCard(page).count()).toBe(1);
    }
    // The page did not scroll underneath while dragging.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await finger.up();
    await roleCard(page).waitFor({ state: 'detached' });
    await button(page, 'Done — pass to Ben').waitFor();
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('holding again shows the same card', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [0] }) });
    const { page } = app;
    const first = await holdAndRead(page);
    const second = await holdAndRead(page);
    expect(second).toEqual(first);
    expect(first.traitor).toBe(true);
    await app.close();
  });

  it('ignores a hold for a moment after the phone changes hands', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [1] }) });
    const { page } = app;
    await holdAndRead(page);
    await button(page, /^Done/).click();
    // Straight after passing, the circle is not live yet: a stray tap shows nothing.
    const circle = page.locator('.hold-btn');
    expect(await circle.isDisabled()).toBe(true);
    const { x, y } = await centre(circle);
    const finger = await Finger.on(page);
    await finger.down(x, y);
    await page.waitForTimeout(150);
    expect(await roleCard(page).count()).toBe(0);
    await finger.up();
    // Shortly after, it works for the next player.
    await holdButton(page).waitFor({ timeout: 3000 });
    expect((await holdAndRead(page)).traitor).toBe(true);
    await app.close();
  });

  it('covers exactly the visible screen, even when the page behind is taller and scrolled', async () => {
    // Long names on a small phone make the handover screen taller than the display.
    const app = await openApp('iPhone SE', { session: dealt(LONG_NAMES, { traitors: [0, 1, 2] }) });
    const { page } = app;
    await holdButton(page).waitFor();
    await page.evaluate(() => window.scrollTo(0, 60));
    const { x, y } = await centre(holdButton(page));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await roleCard(page).waitFor();
    const viewport = page.viewportSize()!;
    const overlay = (await page.locator('.hold-overlay').boundingBox())!;
    expect([overlay.x, overlay.y, overlay.width, overlay.height].map(Math.round)).toEqual([0, 0, viewport.width, viewport.height]);
    const card = (await roleCard(page).boundingBox())!;
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(viewport.height);
    await page.mouse.up();
    await app.close();
  });

  it('hides the card if the app goes to the background mid-hold', async () => {
    const app = await openApp('iPhone 13', { session: dealt(SEVEN, { traitors: [3] }) });
    const { page } = app;
    const { x, y } = await centre(holdButton(page));
    const finger = await Finger.on(page);
    await finger.down(x, y);
    await roleCard(page).waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await roleCard(page).waitFor({ state: 'detached' });
    await finger.up();
    await app.close();
  });
});

describe('a whole round on the phone', () => {
  it('deals to seven, survives reloads, reveals in stages and starts the next round', async () => {
    const app = await openApp('iPhone 13');
    const { page } = app;
    await button(page, /^Traitors/).click();
    await addPlayers(page, SEVEN);
    await button(page, 'More Traitors').click();
    await button(page, 'Start Game').click();

    // First three players look and pass on.
    const seen: Awaited<ReturnType<typeof dealEveryone>> = [];
    for (let i = 0; i < 3; i++) {
      await holdButton(page).waitFor();
      const name = await page.locator('.handover-name').innerText();
      seen.push({ name, ...(await holdAndRead(page)) });
      await button(page, /^Done/).click();
    }
    // An accidental refresh mid-deal: same turn, same roles, nothing showing.
    const before = await stored(page);
    await page.reload();
    await page.locator('.progress', { hasText: '4 / 7' }).waitFor();
    expect(await roleCard(page).count()).toBe(0);
    const after = await stored(page);
    expect(after.current).toEqual(before.current);

    seen.push(...(await dealEveryone(page)));
    expect(seen.map((p) => p.name.toLowerCase())).toEqual(SEVEN.map((n) => n.toLowerCase()));
    const traitors = seen.filter((p) => p.traitor);
    expect(traitors).toHaveLength(2);
    expect(traitors[0].text).toContain(`Fellow Traitor: ${SEVEN.find((n) => n.toLowerCase() === traitors[1].name.toLowerCase())}`);
    expect(new Set(seen.filter((p) => !p.traitor).map((p) => p.text)).size).toBe(1);

    // Playing: rotation is up, nothing secret on screen, and a refresh stays put.
    await page.getByRole('heading', { name: "Everyone's in. Go play." }).waitFor();
    expect(await page.locator('.rotation li').count()).toBe(4);
    await page.reload();
    await page.getByRole('heading', { name: "Everyone's in. Go play." }).waitFor();
    expect(await page.locator('body').innerText()).not.toMatch(/secret mission|Dare ·|Traitors? (was|were)/i);

    // Reveal, then refresh on the reveal: it starts hidden again rather than blurting it out.
    await revealAll(page);
    await page.getByText('Who won?').waitFor();
    await page.reload();
    await page.getByRole('heading', { name: 'The moment of truth' }).waitFor();
    await button(page, 'Reveal the Traitors').click();
    await button(page, 'Reveal the Faithful mission').click();

    await button(page, 'Next Game').click();
    await page.getByRole('dialog', { name: 'Who won?' }).getByRole('button', { name: 'Faithful' }).click();
    await page.locator('.progress', { hasText: '1 / 7' }).waitFor();
    const round2 = await stored(page);
    expect(round2.rounds[0].winner).toBe('faithful');
    expect(round2.current!.round).toBe(2);
    // Nobody is a Traitor twice running.
    expect(round2.current!.traitorIds.some((id) => before.current!.traitorIds.includes(id))).toBe(false);

    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('keeps working with no connection once loaded', async () => {
    const app = await openApp('iPhone 13');
    const { page, context } = app;
    await context.setOffline(true);
    await button(page, /^Traitors/).click();
    await addPlayers(page, SEVEN.slice(0, 5));
    await button(page, 'Start Game').click();
    await dealEveryone(page);
    await revealAll(page);
    await page.getByText('Who won?').waitFor();
    // The app itself never asked the network for anything after loading.
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('loads every file it needs from its own folder (works under the GitHub Pages sub-path)', async () => {
    const app = await openApp('iPhone 13', { goto: false });
    const urls: string[] = [];
    app.page.on('request', (r) => urls.push(r.url()));
    await app.page.goto(BASE_URL);
    await app.page.locator('main').waitFor();
    expect(urls.length).toBeGreaterThan(2);
    for (const url of urls) expect(url.startsWith(BASE_URL)).toBe(true);
    // Built with relative paths, so it does not matter what the repository is called.
    const html = await (await app.page.request.get(BASE_URL)).text();
    expect(html).not.toMatch(/(src|href)="\/(?!\/)/);
    expect(app.problems).toEqual([]);
    await app.close();
  });
});
