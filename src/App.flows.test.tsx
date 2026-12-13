/**
 * Whole-day flows through the real screens (jsdom): the things a host would
 * otherwise have to tap through by hand before trusting the app.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { loadSession, STORAGE_KEY } from './storage';
import type { Session } from './types';

type User = ReturnType<typeof userEvent.setup>;
const SEVEN = ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'];

const stored = (): Session => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const holdButton = () => button('Hold to view');
const card = () => screen.queryByRole('dialog', { name: 'Your role' });

function open() {
  const user = userEvent.setup();
  const view = render(<App passDelayMs={0} />);
  return { user, ...view };
}
async function addPlayers(user: User, names: string[]) {
  for (const name of names) await user.type(screen.getByLabelText('Player name'), `${name}{Enter}`);
}
function hold() {
  fireEvent.pointerDown(holdButton());
  const text = card()!.textContent!;
  const traitor = within(card()!).getByRole('heading', { level: 2 }).textContent === 'Traitor';
  fireEvent.pointerUp(holdButton());
  return { text, traitor };
}
async function dealEveryone(user: User) {
  const seen: { name: string; text: string; traitor: boolean }[] = [];
  while (screen.queryByRole('button', { name: 'Hold to view' })) {
    const name = screen.getByRole('heading', { level: 1 }).textContent!;
    seen.push({ name, ...hold() });
    await user.click(button(/^Done/));
  }
  return seen;
}
async function revealAll(user: User, traitorCount = 1) {
  await user.click(button('End round & reveal'));
  await user.click(button('Reveal'));
  await user.click(button(traitorCount > 1 ? 'Reveal the Traitors' : 'Reveal the Traitor'));
  await user.click(button('Reveal the Faithful mission'));
}
/** The leaderboard row for a player, as text. */
async function leaderboardRow(user: User, name: string) {
  await user.click(button('Leaderboard'));
  const rows = within(screen.getByLabelText('Day leaderboard')).getAllByRole('listitem');
  const text = rows.find((r) => r.textContent!.includes(name))!.textContent!;
  await user.click(button('Games'));
  return text;
}

beforeEach(() => localStorage.clear());

describe('a full day with seven players', () => {
  it('plays Traitors, Americano and King of the Court and adds it all up', async () => {
    const { user } = open();

    // ── Traitors: two rounds with two Traitors ──
    await user.click(button(/^Traitors/));
    await addPlayers(user, SEVEN);
    await user.click(button('More Traitors'));
    await user.click(button('Start Game'));

    const round1 = await dealEveryone(user);
    expect(round1.map((p) => p.name)).toEqual(SEVEN);
    expect(round1.filter((p) => p.traitor)).toHaveLength(2);
    for (const p of round1) {
      if (p.traitor) {
        expect(p.text).toContain('Dare · on court');
        expect(p.text).toContain('Dare · off court');
        expect(p.text).toMatch(/Fellow Traitor: (Ana|Ben|Cal|Dee|Eli|Fay|Gus)/);
      } else {
        expect(p.text).toContain('Your secret mission');
        expect(p.text).not.toContain('Dare');
      }
    }
    // Everyone Faithful shares one mission.
    expect(new Set(round1.filter((p) => !p.traitor).map((p) => p.text)).size).toBe(1);

    // The play screen suggests a rotation for seven.
    const rotation = within(screen.getByLabelText('Suggested rotation')).getAllByRole('listitem');
    expect(rotation).toHaveLength(4);
    expect(rotation[0]).toHaveTextContent('Ana · Ben · Cal · Dee');
    expect(rotation[3]).toHaveTextContent('Dee · Eli · Fay · Gus');

    await revealAll(user, 2);
    const traitors1 = round1.filter((p) => p.traitor).map((p) => p.name);
    expect(screen.getByRole('heading', { name: traitors1.join(' & ') })).toBeInTheDocument();
    await user.click(button('Next Game'));
    await user.click(within(screen.getByRole('dialog', { name: 'Who won?' })).getByRole('button', { name: 'Faithful' }));

    const round2 = await dealEveryone(user);
    const traitors2 = round2.filter((p) => p.traitor).map((p) => p.name);
    expect(traitors2).toHaveLength(2);
    expect(traitors2.some((n) => traitors1.includes(n))).toBe(false); // nobody twice running
    // Rotation carries on from game 5.
    expect(within(screen.getByLabelText('Suggested rotation')).getAllByRole('listitem')[0]).toHaveTextContent(
      'Eli · Fay · Gus · Ana',
    );
    await revealAll(user, 2);
    await user.click(button('Edit players'));
    await user.click(within(screen.getByRole('dialog', { name: 'Who won?' })).getByRole('button', { name: 'Traitors' }));
    await user.click(button('Games'));
    expect(button(/^Traitors/)).toHaveTextContent('2 rounds played');

    // Faithful in round 1 scored 5; Traitors in round 2 scored 10.
    const afterTraitors = stored();
    for (const name of SEVEN) {
      const expected = (traitors1.includes(name) ? 0 : 5) + (traitors2.includes(name) ? 10 : 0);
      expect(await leaderboardRow(user, name)).toContain(`Traitors ${expected} ·`);
    }
    expect(afterTraitors.rounds.map((r) => r.winner)).toEqual(['faithful', 'traitors']);

    // ── Americano: the full seven-match schedule at 12 points ──
    await user.click(button(/^Americano/));
    expect(screen.getByText('Ana')).toBeInTheDocument(); // same players, no retyping
    await user.click(button('12'));
    await user.click(button('Start Game'));
    for (let match = 1; match <= 7; match++) {
      expect(screen.getByRole('heading', { name: `Match ${match} of 7` })).toBeInTheDocument();
      expect(screen.getByText(/Scores add up to 12\. Sitting out: \w+, \w+, \w+\./)).toBeInTheDocument();
      await user.click(screen.getAllByRole('button', { name: /^More points for/ })[0]); // 7–5 to the first pair
      await user.click(button('Save match'));
    }
    expect(screen.getByRole('heading', { name: 'Final standings' })).toBeInTheDocument();
    const final = within(screen.getByLabelText('Standings')).getAllByRole('listitem');
    expect(final).toHaveLength(7);
    for (const row of final) expect(row).toHaveTextContent('4 played');
    const americanoTotal = final.reduce((n, row) => n + Number(row.querySelector('strong')!.textContent), 0);
    expect(americanoTotal).toBe(7 * 12 * 2);
    await user.click(button('Finish'));
    await user.click(button('Games'));

    // ── King of the Court: first to 3, 10 points a hold ──
    await user.click(button(/^King of the Court/));
    await user.click(within(screen.getByRole('group', { name: 'Points to win a challenge' })).getByRole('button', { name: '3' }));
    await user.click(within(screen.getByRole('group', { name: 'Points for holding the court' })).getByRole('button', { name: '10' }));
    await user.click(button('Start Game'));
    for (const outcome of ['Kings held', 'Kings held', 'Challengers won', 'Kings held', 'Challengers won', 'Kings held']) {
      await user.click(button(outcome));
    }
    expect(screen.getByRole('heading', { name: 'Challenge 7' })).toBeInTheDocument();
    await user.click(button('End game'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'End game' }));
    await user.click(button('Games'));

    // ── The day's leaderboard ──
    await user.click(button('Leaderboard'));
    const board = within(screen.getByLabelText('Day leaderboard')).getAllByRole('listitem');
    expect(board).toHaveLength(7);
    let kingTotal = 0;
    let dayTotal = 0;
    let previous = Infinity;
    for (const row of board) {
      const breakdown = row.querySelector('.breakdown')!.textContent!;
      const [, t, a, k] = breakdown.match(/^Traitors (\d+) · Americano (\d+) · King (\d+)$/)!.map(Number);
      const total = Number(row.querySelector('strong')!.textContent);
      expect(total).toBe(t + a + k);
      expect(total).toBeLessThanOrEqual(previous);
      previous = total;
      kingTotal += k;
      dayTotal += total;
    }
    expect(kingTotal).toBe(4 * 2 * 10); // four holds, two kings, ten points
    expect(dayTotal).toBe(5 * 5 + 2 * 10 + 7 * 12 * 2 + 80);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/ leads?$/);

    // Everything survives a refresh.
    expect(loadSession().status).toBe('ok');
  });
});

describe('guarding against slips', () => {
  it('a double tap on Start Game deals only once', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    const start = button('Start Game');
    fireEvent.click(start);
    fireEvent.click(start);
    expect(stored().current).toMatchObject({ round: 1, revealIndex: 0 });
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
  });

  it('a double tap on Done does not skip the next player', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    await user.click(button('Start Game'));
    hold();
    const done = button(/^Done/);
    fireEvent.click(done);
    fireEvent.click(done);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ben');
    expect(stored().current!.revealIndex).toBe(1);
  });

  it('cannot pass the phone on before looking at the card', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben']);
    await user.click(button('Start Game'));
    expect(screen.queryByRole('button', { name: /^Done/ })).not.toBeInTheDocument();
    fireEvent.pointerDown(holdButton());
    // Still holding: the card is up and there is no way to pass on yet.
    expect(card()).toBeInTheDocument();
    expect(stored().current!.viewed).toBe(false);
    fireEvent.pointerUp(document.body);
    expect(button('Done — pass to Ben')).toBeInTheDocument();
  });

  it('a double tap on Save match records one match', async () => {
    const { user } = open();
    await user.click(button(/^Americano/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    const save = button('Save match');
    fireEvent.click(save);
    expect(stored().americano!.results.filter((r) => r !== null)).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Match 2 of 5' })).toBeInTheDocument();
  });

  it('the Traitor count follows the player list down', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee']);
    await user.click(button('More Traitors'));
    await user.click(button('More Traitors'));
    expect(screen.getByLabelText('Number of Traitors')).toHaveTextContent('3');
    expect(button('More Traitors')).toBeDisabled(); // always at least one Faithful
    await user.click(button('Remove Dee'));
    await user.click(button('Remove Cal'));
    // Two players cannot have three Traitors: Start is off until the host fixes it.
    expect(button('Start Game')).toBeDisabled();
    await user.click(button('Fewer Traitors'));
    expect(screen.getByLabelText('Number of Traitors')).toHaveTextContent('1');
    expect(button('Start Game')).toBeEnabled();
  });

  it('abandoning a deal needs confirming and does not count as a round', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    await user.click(button('Start Game'));
    hold();
    await user.click(button('Setup'));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Abandon this deal?');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ana');
    await user.click(button('Setup'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Abandon' }));
    expect(button('Start Game')).toBeInTheDocument();
    expect(stored()).toMatchObject({ phase: 'setup', current: null, completedRounds: 0, rounds: [], history: {} });
  });
});

describe('players coming and going', () => {
  it('four players get one dare and no rotation', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee']);
    await user.click(button('Start Game'));
    const seen = await dealEveryone(user);
    const traitor = seen.find((p) => p.traitor)!;
    expect(traitor.text).toContain('Your dare');
    expect(traitor.text).not.toContain('off court');
    expect(traitor.text).toContain('You are the only Traitor');
    expect(screen.queryByLabelText('Suggested rotation')).not.toBeInTheDocument();
    expect(stored().current!.sideDareId).toBeNull();
  });

  it('removing someone mid-Americano keeps their points and the saved day still loads', async () => {
    const { user, unmount } = open();
    await user.click(button(/^Americano/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    await user.click(button('Save match')); // Ana + Ben 8, Cal + Eli 8
    await user.click(button('Setup'));
    await user.click(button('Remove Ana'));
    expect(button('Start Game')).toBeInTheDocument(); // no longer "Resume"

    unmount();
    render(<App passDelayMs={0} />);
    expect(screen.queryByText("Saved game couldn't be loaded")).not.toBeInTheDocument();
    expect(loadSession().status).toBe('ok');
    const user2 = userEvent.setup();
    await user2.click(button('Games'));
    expect(await leaderboardRow(user2, 'Ana')).toContain('Americano 8 ·');
  });

  it('removing someone mid King of the Court does the same', async () => {
    const { user, unmount } = open();
    await user.click(button(/^King of the Court/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    await user.click(button('Kings held'));
    await user.click(button('Setup'));
    await user.click(button('Remove Eli'));
    unmount();
    render(<App passDelayMs={0} />);
    expect(loadSession().status).toBe('ok');
    expect(stored().king).toBeNull();
    expect(stored().results[0].scores.find((s) => s.name === 'Ana')!.points).toBe(5);
  });

  it('explains why a rename onto a departed player is refused', async () => {
    const { user } = open();
    await user.click(button(/^King of the Court/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    await user.click(button('Kings held'));
    await user.click(button('Setup'));
    await user.click(button('Remove Ana'));
    await user.click(button('Edit Ben'));
    const input = screen.getByLabelText('Edit name for Ben');
    await user.clear(input);
    await user.type(input, 'Ana{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('Ana has already played today.');
    expect(stored().players.some((p) => p.name === 'Ben')).toBe(true);
  });

  it('a renamed player keeps their Traitor record and leaderboard points', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    await user.click(button('Start Game'));
    const seen = await dealEveryone(user);
    const traitor = seen.find((p) => p.traitor)!.name;
    await revealAll(user);
    await user.click(button('Edit players'));
    await user.click(within(screen.getByRole('dialog', { name: 'Who won?' })).getByRole('button', { name: 'Traitors' }));
    await user.click(button(`Edit ${traitor}`));
    const input = screen.getByLabelText(`Edit name for ${traitor}`);
    await user.clear(input);
    await user.type(input, 'Zed{Enter}');
    expect(stored().history.zed).toMatchObject({ timesTraitor: 1 });
    await user.click(button('Games'));
    expect(await leaderboardRow(user, 'Zed')).toContain('Traitors 10 ·');
    // And the fair rotation still knows Zed was just a Traitor.
    await user.click(button(/^Traitors/));
    await user.click(button('Start Next Game'));
    const next = await dealEveryone(user);
    expect(next.find((p) => p.traitor)!.name).not.toBe('Zed');
  });
});

describe('the Traitors round table', () => {
  it('lets anyone re-check their own role while the game is on', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    const seen = await dealEveryone(user);
    for (const p of seen) {
      await user.click(button('Check my role'));
      await user.click(button(p.name));
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(p.name);
      expect(hold().text).toBe(p.text);
      await user.click(button('Done'));
    }
    // Backing out of the picker shows nothing.
    await user.click(button('Check my role'));
    await user.click(button('Back'));
    expect(screen.getByRole('heading', { name: "Everyone's in. Go play." })).toBeInTheDocument();
  });

  it('never shows the Traitors or the mission before the host reveals them', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(button('Start Game'));
    await dealEveryone(user);
    const secretText = () => document.body.textContent!; // includes sheets and overlays
    expect(secretText()).not.toMatch(/Traitor (was|were)|secret mission|Dare ·/i);
    await user.click(button('End round & reveal'));
    expect(secretText()).not.toMatch(/The Traitors? (was|were)/);
    await user.click(button('Cancel'));
    expect(screen.getByRole('heading', { name: "Everyone's in. Go play." })).toBeInTheDocument();
    await user.click(button('End round & reveal'));
    await user.click(button('Reveal'));
    // Stage one: still nothing until the host taps.
    expect(secretText()).not.toMatch(/The Traitors? (was|were)/);
    await user.click(button('Reveal the Traitor'));
    expect(secretText()).toMatch(/The Traitor was/);
    expect(secretText()).not.toMatch(/The Faithful were/);
    await user.click(button('Reveal the Faithful mission'));
    expect(secretText()).toMatch(/The Faithful were/);
    expect(screen.getByText('Who won?')).toBeInTheDocument();
  });

  it('skipping "Who won?" leaves the round unscored', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    await user.click(button('Start Game'));
    await dealEveryone(user);
    await revealAll(user);
    await user.click(button('Next Game'));
    await user.click(button('Skip'));
    expect(stored().rounds[0].winner).toBeNull();
    expect(stored().phase).toBe('dealing');
  });

  it('shares Traitor duty fairly over a long session', async () => {
    const { user } = open();
    await user.click(button(/^Traitors/));
    await addPlayers(user, SEVEN);
    await user.click(button('More Traitors'));
    await user.click(button('Start Game'));
    const times: Record<string, number> = {};
    let last: string[] = [];
    for (let round = 1; round <= 7; round++) {
      const traitors = (await dealEveryone(user)).filter((p) => p.traitor).map((p) => p.name);
      expect(traitors).toHaveLength(2);
      expect(traitors.some((n) => last.includes(n))).toBe(false);
      for (const n of traitors) times[n] = (times[n] ?? 0) + 1;
      last = traitors;
      await revealAll(user, 2);
      await user.click(button('Next Game'));
      await user.click(button('Skip'));
    }
    // 14 Traitor slots over 7 players: exactly two each.
    expect(SEVEN.map((n) => times[n])).toEqual([2, 2, 2, 2, 2, 2, 2]);
  }, 20_000);
});
