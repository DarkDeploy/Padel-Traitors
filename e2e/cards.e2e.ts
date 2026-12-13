/**
 * The role card cannot be scrolled while you are holding the screen, so every
 * card has to fit the phone in one go. These tests put every mission and dare
 * on the smallest phones, with the longest names, and measure.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { COURT_DARES, FAITHFUL_MISSIONS, SIDE_DARES } from '../src/missions';
import { closeBrowser, dealt, holdButton, LONG_NAMES, openApp, PHONES, roleCard, seed, SEVEN } from './helpers';
import type { Page } from 'playwright';
import type { Session } from '../src/types';

afterAll(closeBrowser);

const longest = (list: readonly { id: string; title: string; text: string }[]) =>
  [...list].sort((a, b) => b.text.length + b.title.length - (a.text.length + a.title.length))[0].id;

/** Loads the saved deal, holds the screen, and reports anything on the card that is cut off. */
async function cardProblems(page: Page, session: Session): Promise<string[]> {
  await seed(page, session);
  await page.reload();
  await holdButton(page).waitFor();
  const box = (await holdButton(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await roleCard(page).waitFor();
  await page.waitForTimeout(350); // let the entrance animation finish before measuring
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const card = document.querySelector('.hold-overlay .role-card')!;
    const c = card.getBoundingClientRect();
    if (c.top < 0 || c.bottom > vh) out.push(`card runs off the screen: top ${Math.round(c.top)}, bottom ${Math.round(c.bottom)} of ${vh}`);
    if (c.left < 0 || c.right > vw) out.push(`card is wider than the screen: ${Math.round(c.left)}–${Math.round(c.right)} of ${vw}`);
    for (const el of card.querySelectorAll('h2, h3, p')) {
      const r = el.getBoundingClientRect();
      const text = (el.textContent ?? '').slice(0, 40);
      if (r.top < 0 || r.bottom > vh + 0.5) out.push(`"${text}" is cut off vertically`);
      if (r.left < c.left - 0.5 || r.right > c.right + 0.5) out.push(`"${text}" spills out of the card sideways`);
      if (el.scrollWidth > el.clientWidth + 1) out.push(`"${text}" is clipped`);
      // Effective size after any shrink-to-fit: body text stays at 13px or more, the small caps labels at 10px.
      const size = parseFloat(getComputedStyle(el).fontSize) * (c.width / (card as HTMLElement).offsetWidth);
      if (size < (el.classList.contains('label') ? 10 : 13)) out.push(`"${text}" is too small to read (${size.toFixed(1)}px)`);
    }
    return out;
  });
  await page.mouse.up();
  return problems;
}

describe.concurrent.each(PHONES)('role cards on %s', (device) => {
  it.concurrent('every Faithful mission fits', async () => {
    const app = await openApp(device);
    for (const mission of FAITHFUL_MISSIONS) {
      const session = dealt(LONG_NAMES, { traitors: [1], mission: mission.id, turn: 0 });
      expect(await cardProblems(app.page, session), `Faithful card: ${mission.title}`).toEqual([]);
    }
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it.concurrent('every on-court dare fits beside the longest off-court dare, with two long-named fellow Traitors', async () => {
    const app = await openApp(device);
    const side = longest(SIDE_DARES);
    for (const dare of COURT_DARES) {
      const session = dealt(LONG_NAMES, { traitors: [0, 1, 2], courtDare: dare.id, sideDare: side, turn: 0 });
      expect(await cardProblems(app.page, session), `Traitor card: ${dare.title} + ${side}`).toEqual([]);
    }
    await app.close();
  });

  it.concurrent('every off-court dare fits beside the longest on-court dare', async () => {
    const app = await openApp(device);
    const court = longest(COURT_DARES);
    for (const dare of SIDE_DARES) {
      const session = dealt(LONG_NAMES, { traitors: [0, 1, 2], courtDare: court, sideDare: dare.id, turn: 0 });
      expect(await cardProblems(app.page, session), `Traitor card: ${court} + ${dare.title}`).toEqual([]);
    }
    await app.close();
  });

  it.concurrent('the lone-Traitor and single-dare cards fit', async () => {
    const app = await openApp(device);
    const lone = dealt(SEVEN, { traitors: [0], courtDare: longest(COURT_DARES), sideDare: longest(SIDE_DARES) });
    expect(await cardProblems(app.page, lone)).toEqual([]);
    const four = dealt(LONG_NAMES.slice(0, 4), { traitors: [0, 1], courtDare: longest(COURT_DARES), sideDare: null });
    expect(await cardProblems(app.page, four)).toEqual([]);
    await app.close();
  });
});
