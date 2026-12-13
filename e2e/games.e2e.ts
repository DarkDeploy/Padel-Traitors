/** Americano, King of the Court, the leaderboard and resets, tapped through on a phone. */
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { addPlayers, button, closeBrowser, dealEveryone, openApp, revealAll, SEVEN, sessionWith, stored } from './helpers';

afterAll(closeBrowser);

/** Reads a standings list as [name, points] pairs, top first. */
async function table(page: Page, label: string): Promise<[string, number][]> {
  return page.getByLabel(label).locator('li').evaluateAll((rows) =>
    rows.map((li) => {
      const name = li.querySelector('.standing-name')!.childNodes[0].textContent!.trim();
      return [name, Number(li.querySelector('strong')!.textContent)] as [string, number];
    }),
  );
}

describe('Americano on the phone', () => {
  it('plays all seven matches with steppers on both pairs and ends with fair standings', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(SEVEN, 'americano') });
    const { page } = app;
    await button(page, '20').click();
    await button(page, 'Start Game').click();

    const partnerships = new Set<string>();
    const satOut: string[][] = [];
    for (let match = 1; match <= 7; match++) {
      await page.getByRole('heading', { name: `Match ${match} of 7` }).waitFor();
      const pairs = await page.locator('.pair-names').allInnerTexts();
      expect(pairs).toHaveLength(2);
      for (const pair of pairs) {
        const key = pair.split(' + ').sort().join('+');
        expect(partnerships.has(key), `partnership repeated: ${key}`).toBe(false);
        partnerships.add(key);
      }
      const note = await page.getByText(/Scores add up to 20/).innerText();
      const out = note.match(/Sitting out: (.*)\./)![1].split(', ');
      expect(out).toHaveLength(3);
      if (satOut.length) for (const name of out) expect(satOut[satOut.length - 1], `${name} sat out twice running`).not.toContain(name);
      satOut.push(out);

      // The two scores always add up, whichever stepper is used.
      const a = page.getByLabel(/^Points for /).first();
      const b = page.getByLabel(/^Points for /).last();
      expect([await a.innerText(), await b.innerText()]).toEqual(['10', '10']);
      await page.getByRole('button', { name: /^More points for/ }).first().click();
      await page.getByRole('button', { name: /^More points for/ }).first().click();
      expect([await a.innerText(), await b.innerText()]).toEqual(['12', '8']);
      await page.getByRole('button', { name: /^More points for/ }).last().click();
      expect([await a.innerText(), await b.innerText()]).toEqual(['11', '9']);
      await button(page, 'Save match').click();
    }

    await page.getByRole('heading', { name: 'Final standings' }).waitFor();
    const standings = await table(page, 'Standings');
    expect(standings).toHaveLength(7);
    expect(standings.reduce((n, [, pts]) => n + pts, 0)).toBe(7 * 20 * 2);
    expect(await page.getByText('4 played').count()).toBe(7);
    for (let i = 1; i < standings.length; i++) expect(standings[i - 1][1]).toBeGreaterThanOrEqual(standings[i][1]);

    // The steppers stop at the ends.
    await button(page, 'Undo last match').click();
    await page.getByRole('heading', { name: 'Match 7 of 7' }).waitFor();
    for (let i = 0; i < 25; i++) {
      const more = page.getByRole('button', { name: /^More points for/ }).first();
      if (await more.isDisabled()) break;
      await more.click();
    }
    expect(await page.getByLabel(/^Points for /).first().innerText()).toBe('20');
    expect(await page.getByLabel(/^Points for /).last().innerText()).toBe('0');
    expect(await page.getByRole('button', { name: /^Fewer points for/ }).last().isDisabled()).toBe(true);
    await button(page, 'Save match').click();
    await button(page, 'Finish').click();
    expect((await stored(page)).results).toHaveLength(1);
    expect(app.problems).toEqual([]);
    await app.close();
  });

  it('carries on after a refresh mid-match', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(SEVEN, 'americano') });
    const { page } = app;
    await button(page, 'Start Game').click();
    await button(page, 'Save match').click();
    await button(page, 'Save match').click();
    await page.reload();
    await page.getByRole('heading', { name: 'Match 3 of 7' }).waitFor();
    expect((await table(page, 'Standings')).reduce((n, [, pts]) => n + pts, 0)).toBe(2 * 16 * 2);
    await app.close();
  });
});

describe('King of the Court on the phone', () => {
  it('keeps four different people on court, scores only the kings and ends into the leaderboard', async () => {
    const app = await openApp('iPhone 13', { session: sessionWith(SEVEN, 'king') });
    const { page } = app;
    await page.getByRole('group', { name: 'Points to win a challenge' }).getByRole('button', { name: '7' }).click();
    await page.getByRole('group', { name: 'Points for holding the court' }).getByRole('button', { name: '3' }).click();
    await button(page, 'Start Game').click();
    await page.getByText(/First to 7\. Challengers serve first\. Next up:/).waitFor();
    await page.getByText('Kings score 3 points each for holding the court.').waitFor();

    const expected: Record<string, number> = Object.fromEntries(SEVEN.map((n) => [n, 0]));
    const challengerPairs = new Set<string>();
    const outcomes = ['held', 'held', 'won', 'held', 'won', 'won', 'held', 'held', 'held', 'won', 'held', 'won', 'held', 'held'];
    for (const [i, outcome] of outcomes.entries()) {
      await page.getByRole('heading', { name: `Challenge ${i + 1}` }).waitFor();
      const [kings, challengers] = (await page.locator('.court-names').allInnerTexts()).map((t) => t.split(' + '));
      const waiting = (await page.getByText(/Next up:/).innerText()).match(/Next up: (.*)\./)![1].split(', ');
      expect(new Set([...kings, ...challengers, ...waiting]).size).toBe(7);
      challengerPairs.add([...challengers].sort().join('+'));
      if (outcome === 'held') for (const k of kings) expected[k] += 3;
      await button(page, outcome === 'held' ? 'Kings held' : 'Challengers won').click();
      if (outcome === 'won') {
        // The challengers take the throne.
        await page.getByRole('heading', { name: `Challenge ${i + 2}` }).waitFor();
        expect((await page.locator('.court-names').first().innerText()).split(' + ')).toEqual(challengers);
      }
    }
    expect(challengerPairs.size).toBeGreaterThan(4); // partners keep changing
    expect(Object.fromEntries(await table(page, 'Standings'))).toEqual(expected);

    // Undo takes the last result straight back off.
    await button(page, 'Undo last challenge').click();
    await page.getByRole('heading', { name: `Challenge ${outcomes.length}` }).waitFor();
    await button(page, 'Kings held').click();

    await page.reload(); // mid-game refresh
    await page.getByRole('heading', { name: `Challenge ${outcomes.length + 1}` }).waitFor();
    expect(Object.fromEntries(await table(page, 'Standings'))).toEqual(expected);

    await button(page, 'End game').click();
    const leader = Object.entries(expected).sort((a, b) => b[1] - a[1])[0];
    await page.getByRole('alertdialog').getByText(`leads with ${leader[1]}`).waitFor();
    await page.getByRole('alertdialog').getByRole('button', { name: 'End game' }).click();
    await button(page, 'Games').click();
    await button(page, 'Leaderboard').click();
    const board = Object.fromEntries(await table(page, 'Day leaderboard'));
    expect(board).toEqual(expected);
    expect(app.problems).toEqual([]);
    await app.close();
  });
});

describe('the day leaderboard on the phone', () => {
  it('adds up all three games, survives a refresh, and resets game by game', async () => {
    const app = await openApp('iPhone 13');
    const { page } = app;

    // Traitors: one round, Traitors win.
    await button(page, /^Traitors/).click();
    await addPlayers(page, SEVEN.slice(0, 5));
    await button(page, 'Start Game').click();
    const seen = await dealEveryone(page);
    const traitor = SEVEN.find((n) => n.toLowerCase() === seen.find((p) => p.traitor)!.name.toLowerCase())!;
    await revealAll(page);
    await button(page, 'Edit players').click();
    await page.getByRole('dialog', { name: 'Who won?' }).getByRole('button', { name: 'Traitors' }).click();
    await button(page, 'Games').click();

    // Americano: one match, 10–6.
    await button(page, /^Americano/).click();
    await button(page, 'Start Game').click();
    await page.getByRole('button', { name: /^More points for/ }).first().click();
    await page.getByRole('button', { name: /^More points for/ }).first().click();
    await button(page, 'Save match').click();
    await button(page, 'Setup').click();
    await button(page, 'Games').click();
    await page.locator('.mode-americano .mode-status', { hasText: 'Match 2 of 5' }).waitFor();

    // King of the Court: two holds at 5.
    await button(page, /^King of the Court/).click();
    await button(page, 'Start Game').click();
    await button(page, 'Kings held').click();
    await button(page, 'Kings held').click();
    await button(page, 'Setup').click();
    await button(page, 'Games').click();
    await page.locator('.mode-king .mode-status', { hasText: 'Challenge 3 in progress' }).waitFor();

    const expectedTotal = 10 + 16 * 2 + 2 * 2 * 5;
    const total = async () => {
      await button(page, 'Leaderboard').click();
      const rows = await table(page, 'Day leaderboard');
      await button(page, 'Games').click();
      return rows;
    };
    let rows = await total();
    expect(rows.reduce((n, [, pts]) => n + pts, 0)).toBe(expectedTotal);
    expect(rows.find(([name]) => name === traitor)![1]).toBeGreaterThanOrEqual(10);

    await page.reload();
    rows = await total();
    expect(rows.reduce((n, [, pts]) => n + pts, 0)).toBe(expectedTotal);

    // Reset just King of the Court.
    await button(page, /^King of the Court/).click();
    await button(page, 'Reset').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset' }).click();
    await button(page, 'Games').click();
    rows = await total();
    expect(rows.reduce((n, [, pts]) => n + pts, 0)).toBe(expectedTotal - 20);

    // Reset everything from the home screen: players stay, scores go.
    await button(page, 'Reset all games').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Reset all' }).click();
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    expect(await button(page, 'Leaderboard').count()).toBe(0);
    expect(await button(page, 'Reset all games').count()).toBe(0);
    const after = await stored(page);
    expect(after.players.map((p) => p.name)).toEqual(SEVEN.slice(0, 5));
    expect([after.rounds, after.results, after.americano, after.king]).toEqual([[], [], null, null]);
    expect(app.problems).toEqual([]);
    await app.close();
  });
});
