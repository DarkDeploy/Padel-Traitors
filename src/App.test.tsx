import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { getDare, getFaithfulMission } from './missions';
import { STORAGE_KEY } from './storage';
import type { Session } from './types';

type User = ReturnType<typeof userEvent.setup>;

const stored = (): Session => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const holdButton = () => screen.getByRole('button', { name: 'Hold to view' });
const card = () => screen.queryByRole('dialog', { name: 'Your role' });

/** Renders the app and enters the Traitors mode (the home screen is tested separately). */
function setup() {
  const user = userEvent.setup();
  const utils = render(<App passDelayMs={0} />);
  fireEvent.click(screen.getByRole('button', { name: /^Traitors/ }));
  return { user, ...utils };
}

async function addPlayers(user: User, names: string[]) {
  for (const name of names) {
    await user.type(screen.getByLabelText('Player name'), `${name}{Enter}`);
  }
}

async function startGame(user: User, names = ['Ana', 'Ben', 'Cal', 'Dee']) {
  await addPlayers(user, names);
  await user.click(screen.getByRole('button', { name: 'Start Game' }));
}

/** Presses and holds, reads the card, then lets go. */
function hold(): { text: string; traitor: boolean } {
  fireEvent.pointerDown(holdButton());
  const text = card()!.textContent!;
  const traitor = within(card()!).getByRole('heading', { level: 2 }).textContent === 'Traitor';
  fireEvent.pointerUp(holdButton());
  return { text, traitor };
}
const holdAndRead = () => hold().text;

/** Every remaining player holds to view and passes on. */
async function dealEveryone(user: User) {
  const seen: { name: string; text: string; traitor: boolean }[] = [];
  while (screen.queryByRole('button', { name: 'Hold to view' })) {
    const name = screen.getByRole('heading', { level: 1 }).textContent!;
    seen.push({ name, ...hold() });
    await user.click(screen.getByRole('button', { name: /^Done/ }));
  }
  return seen;
}

beforeEach(() => localStorage.clear());

describe('home', () => {
  it('offers both modes and remembers progress', async () => {
    const user = userEvent.setup();
    render(<App passDelayMs={0} />);
    expect(screen.getByRole('heading', { name: 'Padel' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leaderboard' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Americano/ }));
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Games' }));
    await user.click(screen.getByRole('button', { name: /^Traitors/ }));
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument();
    expect(document.documentElement.dataset.mode).toBe('traitors');
  });
});

describe('setup', () => {
  it('explains how to play', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'How it works' }));
    expect(screen.getByRole('dialog', { name: 'How it works' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('dismisses a sheet by dragging the handle down, but not a short drag', async () => {
    const { user, container } = setup();
    await user.click(screen.getByRole('button', { name: 'How it works' }));
    const handle = () => container.querySelector('.sheet-handle')!;
    fireEvent.pointerDown(handle(), { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 140 });
    fireEvent.pointerUp(handle(), { pointerId: 1, clientY: 140 });
    expect(screen.getByRole('dialog', { name: 'How it works' })).toBeInTheDocument();
    fireEvent.pointerDown(handle(), { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 260 });
    fireEvent.pointerUp(handle(), { pointerId: 1, clientY: 260 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('locks page scrolling while a sheet is open', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'How it works' }));
    expect(document.body.style.position).toBe('fixed');
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(document.body.style.position).toBe('');
  });

  it('requires two players and blocks duplicate names', async () => {
    const { user } = setup();
    const start = screen.getByRole('button', { name: 'Start Game' });
    expect(start).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await user.type(screen.getByLabelText('Player name'), '   ');
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    await addPlayers(user, ['Ana']);
    expect(start).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await addPlayers(user, [' ANA ']);
    expect(screen.getByText('ANA is already playing.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Player name'));
    await addPlayers(user, ['Ben']);
    expect(start).toBeEnabled();
  });

  it('edits and removes players', async () => {
    const { user } = setup();
    await addPlayers(user, ['Ana', 'Ben']);
    await user.click(screen.getByRole('button', { name: 'Edit Ana' }));
    const input = screen.getByLabelText('Edit name for Ana');
    await user.clear(input);
    await user.type(input, 'Anna{Enter}');
    expect(screen.getByText('Anna')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Ben' }));
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
  });

  it('keeps at least one Faithful', async () => {
    const { user } = setup();
    await addPlayers(user, ['Ana', 'Ben', 'Cal']);
    const more = screen.getByRole('button', { name: 'More Traitors' });
    await user.click(more);
    expect(screen.getByLabelText('Number of Traitors')).toHaveTextContent('2');
    expect(more).toBeDisabled();
  });
});

describe('dealing', () => {
  it('shows the card only while held, then passes to each player in turn', async () => {
    const { user } = setup();
    await startGame(user);
    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ana');
    expect(card()).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Done/ })).not.toBeInTheDocument();

    fireEvent.pointerDown(holdButton());
    expect(card()).toBeInTheDocument();
    // Moving the finger around (even off the button) keeps the card up.
    fireEvent.pointerMove(document.body, { clientX: 10, clientY: 500 });
    fireEvent.pointerLeave(holdButton());
    expect(card()).toBeInTheDocument();
    fireEvent.pointerUp(document.body);
    expect(card()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done — pass to Ben' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ben');
    expect(card()).not.toBeInTheDocument();

    const seen = await dealEveryone(user);
    expect(seen.map((s) => s.name)).toEqual(['Ben', 'Cal', 'Dee']);
    expect(screen.getByRole('heading', { name: "Everyone's in. Go play." })).toBeInTheDocument();
  });

  it('gives Faithful their mission and Traitors a different one', async () => {
    const { user } = setup();
    await startGame(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay']);
    const { faithfulMissionId, courtDareId, sideDareId } = stored().current!;
    const faithful = getFaithfulMission(faithfulMissionId)!;
    const court = getDare(courtDareId)!;
    const side = getDare(sideDareId!)!;
    const seen = await dealEveryone(user);

    const traitors = seen.filter((s) => s.traitor);
    expect(traitors).toHaveLength(1);
    for (const s of seen) {
      if (s.traitor) {
        expect(s.text).toContain('Dare · on court');
        expect(s.text).toContain(court.text);
        expect(s.text).toContain('Dare · off court');
        expect(s.text).toContain(side.text);
        expect(s.text).not.toContain(faithful.title);
        expect(s.text).toContain('You are the only Traitor');
      } else {
        expect(s.text).toContain(faithful.text);
        expect(s.text).not.toContain(court.title);
        expect(s.text).not.toContain(side.title);
      }
    }
  });

  it('tells Traitors who their fellow Traitors are', async () => {
    const { user } = setup();
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(screen.getByRole('button', { name: 'More Traitors' }));
    await user.click(screen.getByRole('button', { name: 'Start Game' }));
    const seen = await dealEveryone(user);
    const [a, b] = seen.filter((s) => s.traitor);
    expect(a.text).toContain(`Fellow Traitor: ${b.name}`);
    expect(b.text).toContain(`Fellow Traitor: ${a.name}`);
    expect(a.text).toContain('Between you, pull off');
  });

  it('ignores holds until the pass delay has passed', async () => {
    const user = userEvent.setup();
    render(<App passDelayMs={10_000} />);
    await user.click(screen.getByRole('button', { name: /^Traitors/ }));
    await addPlayers(user, ['Ana', 'Ben']);
    await user.click(screen.getByRole('button', { name: 'Start Game' }));
    expect(holdButton()).toBeDisabled();
    fireEvent.pointerDown(holdButton());
    expect(card()).not.toBeInTheDocument();
  });
});

describe('playing and reveal', () => {
  it('lets a player re-check their role once everyone is in', async () => {
    const { user } = setup();
    await startGame(user, ['Ana', 'Ben', 'Cal']);
    const seen = await dealEveryone(user);
    await user.click(screen.getByRole('button', { name: 'Check my role' }));
    await user.click(screen.getByRole('button', { name: 'Cal' }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cal');
    expect(holdAndRead()).toBe(seen[2].text);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByRole('heading', { name: "Everyone's in. Go play." })).toBeInTheDocument();
  });

  it('reveals both missions and the Traitors at the end of the round', async () => {
    const { user } = setup();
    await startGame(user);
    const seen = await dealEveryone(user);
    const { faithfulMissionId, courtDareId } = stored().current!;
    await user.click(screen.getByRole('button', { name: 'End round & reveal' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('agree out loud on one suspect');
    await user.click(within(dialog).getByRole('button', { name: 'Reveal' }));

    // Revealed in stages: Traitors first, then the Faithful mission.
    expect(screen.getByText('The moment of truth')).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(getDare(courtDareId)!.text))).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reveal the Traitor' }));
    expect(screen.getByText(new RegExp(getDare(courtDareId)!.text))).toBeInTheDocument();
    // Four players: no side dare dealt.
    expect(screen.queryByText(/Did they pull either off/)).not.toBeInTheDocument();
    expect(screen.queryByText(getFaithfulMission(faithfulMissionId)!.text)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reveal the Faithful mission' }));
    expect(screen.getByText(getFaithfulMission(faithfulMissionId)!.text)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: seen.find((s) => s.traitor)!.name })).toBeInTheDocument();
    expect(screen.getByText('Who won?')).toBeInTheDocument();
    expect(stored().phase).toBe('revealed');

    // Who won is asked when the host starts the next game.
    await user.click(screen.getByRole('button', { name: 'Next Game' }));
    const sheet = screen.getByRole('dialog', { name: 'Who won?' });
    await user.click(within(sheet).getByRole('button', { name: /^Traitors/ }));
    expect(stored().rounds[0].winner).toBe('traitors');
    expect(stored().phase).toBe('dealing');
  });

  it('starts the next round after confirmation, keeping players', async () => {
    const { user } = setup();
    await startGame(user);
    const first = await dealEveryone(user);
    const firstMission = stored().current!.faithfulMissionId;
    await user.click(screen.getByRole('button', { name: 'End round & reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Traitor' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Faithful mission' }));
    await user.click(screen.getByRole('button', { name: 'Next Game' }));
    await user.click(screen.getByRole('button', { name: /^Faithful/ }));

    expect(screen.getByText('1 / 4')).toBeInTheDocument();
    expect(stored().rounds[0].winner).toBe('faithful');
    expect(stored().current!.faithfulMissionId).not.toBe(firstMission);
    const second = await dealEveryone(user);
    expect(second.find((s) => s.traitor)!.name).not.toBe(first.find((s) => s.traitor)!.name);
    expect(stored().completedRounds).toBe(2);

    // Earlier rounds are listed in the History sheet on setup.
    await user.click(screen.getByRole('button', { name: 'End round & reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Traitor' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Faithful mission' }));
    // Leaving the reveal asks who won too, so the last round of the day counts.
    await user.click(screen.getByRole('button', { name: 'Edit players' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Who won?' })).getByRole('button', { name: 'Traitors' }));
    expect(stored().rounds[1].winner).toBe('traitors');
    expect(stored().phase).toBe('setup');
    await user.click(screen.getByRole('button', { name: 'Scores' }));
    const sheet = screen.getByRole('dialog', { name: 'Scores' });
    expect(within(sheet).getByLabelText('Session score')).toHaveTextContent('Faithful 1 – 1 Traitors');
    expect(within(sheet).getByText('Round 1')).toBeInTheDocument();
    expect(within(sheet).getByText(getFaithfulMission(firstMission)!.title)).toBeInTheDocument();
  });

  it('resets only Traitors from its own setup, keeping the players', async () => {
    const { user } = setup();
    await startGame(user, ['Ana', 'Ben']);
    await dealEveryone(user);
    await user.click(screen.getByRole('button', { name: 'End round & reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Traitor' }));
    await user.click(screen.getByRole('button', { name: 'Reveal the Faithful mission' }));
    await user.click(screen.getByRole('button', { name: 'Edit players' }));
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByRole('button', { name: 'Start Next Game' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Reset Traitors?');
    await user.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(stored().rounds).toEqual([]);
    expect(stored().history).toEqual({});
    expect(stored().players).toHaveLength(2);
  });
});

describe('resetting', () => {
  it('resets one game without touching the others, and everything from the home screen', async () => {
    const user = userEvent.setup();
    render(<App passDelayMs={0} />);
    expect(screen.queryByRole('button', { name: 'Reset all games' })).not.toBeInTheDocument();

    // Score something in Americano and in King of the Court.
    await user.click(screen.getByRole('button', { name: /^Americano/ }));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee']);
    await user.click(screen.getByRole('button', { name: 'Start Game' }));
    await user.click(screen.getByRole('button', { name: 'Save match' }));
    await user.click(screen.getByRole('button', { name: 'Setup' }));
    await user.click(screen.getByRole('button', { name: 'Games' }));
    await user.click(screen.getByRole('button', { name: /^King of the Court/ }));
    await user.click(screen.getByRole('button', { name: 'Start Game' }));
    await user.click(screen.getByRole('button', { name: 'Kings held' }));
    await user.click(screen.getByRole('button', { name: 'Setup' }));

    // Resetting King of the Court leaves Americano alone.
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Reset King of the Court?');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset' }));
    expect(stored().king).toBeNull();
    expect(stored().americano!.results[0]).toBe(8);
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument();

    // Reset all, from the home screen, clears the rest but keeps the players.
    await user.click(screen.getByRole('button', { name: 'Games' }));
    await user.click(screen.getByRole('button', { name: 'Reset all games' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Players stay');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset all' }));
    expect(stored().americano).toBeNull();
    expect(stored().players).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Leaderboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset all games' })).not.toBeInTheDocument();
  });
});

describe('americano', () => {
  it('runs a five-player Americano with standings and undo', async () => {
    const user = userEvent.setup();
    render(<App passDelayMs={0} />);
    await user.click(screen.getByRole('button', { name: /^Americano/ }));
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli']);
    await user.click(screen.getByRole('button', { name: '12' }));
    await user.click(screen.getByRole('button', { name: '16' }));
    await user.click(screen.getByRole('button', { name: 'Start Game' }));
    expect(document.documentElement.dataset.mode).toBe('americano');
    expect(screen.getByRole('heading', { name: 'Match 1 of 5' })).toBeInTheDocument();
    expect(screen.getByText('Ana + Ben')).toBeInTheDocument();
    expect(screen.getByText('Cal + Eli')).toBeInTheDocument();
    expect(screen.getByText(/Sitting out: Dee/)).toBeInTheDocument();

    // 8–8 by default; either stepper moves both. Bump to 10 – 6.
    await user.click(screen.getByRole('button', { name: 'More points for Ana and Ben' }));
    await user.click(screen.getByRole('button', { name: 'Fewer points for Cal and Eli' }));
    expect(screen.getByLabelText('Points for Ana and Ben')).toHaveTextContent('10');
    expect(screen.getByLabelText('Points for Cal and Eli')).toHaveTextContent('6');
    await user.click(screen.getByRole('button', { name: 'Save match' }));
    expect(screen.getByRole('heading', { name: 'Match 2 of 5' })).toBeInTheDocument();
    const rows = within(screen.getByLabelText('Standings')).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Ana');
    expect(rows[0]).toHaveTextContent('10');
    expect(stored().americano!.results[0]).toBe(10);

    await user.click(screen.getByRole('button', { name: 'Undo last match' }));
    expect(screen.getByRole('heading', { name: 'Match 1 of 5' })).toBeInTheDocument();

    // Leaving keeps progress; setup offers to resume and home shows where it's up to.
    await user.click(screen.getByRole('button', { name: 'Save match' }));
    await user.click(screen.getByRole('button', { name: 'Setup' }));
    expect(screen.getByRole('button', { name: '12' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Games' }));
    expect(screen.getByText('Match 2 of 5')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Americano/ }));
    await user.click(screen.getByRole('button', { name: 'Resume Game' }));
    expect(screen.getByRole('heading', { name: 'Match 2 of 5' })).toBeInTheDocument();
    for (let m = 2; m <= 5; m++) await user.click(screen.getByRole('button', { name: 'Save match' }));
    expect(screen.getByRole('heading', { name: 'Final standings' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByRole('button', { name: 'Start Game' })).toBeInTheDocument();
    expect(stored().americano).toBeNull();
  });
});

describe('king of the court', () => {
  it('plays challenges, scores the kings and ends into the leaderboard', async () => {
    const user = userEvent.setup();
    render(<App passDelayMs={0} />);
    await user.click(screen.getByRole('button', { name: /^King of the Court/ }));
    expect(document.documentElement.dataset.mode).toBe('king');
    await addPlayers(user, ['Ana', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus']);
    await user.click(within(screen.getByRole('group', { name: 'Points to win a challenge' })).getByRole('button', { name: '3' }));
    await user.click(within(screen.getByRole('group', { name: 'Points for holding the court' })).getByRole('button', { name: '10' }));
    await user.click(screen.getByRole('button', { name: 'Start Game' }));

    expect(screen.getByRole('heading', { name: 'Challenge 1' })).toBeInTheDocument();
    expect(screen.getByText('Ana + Ben')).toBeInTheDocument();
    expect(screen.getByText('Cal + Dee')).toBeInTheDocument();
    expect(screen.getByText(/First to 3\. .* Next up: Eli, Fay, Gus\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End game' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Kings held' }));
    expect(screen.getByText('Eli + Fay')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Challengers won' }));
    expect(screen.getByRole('heading', { name: 'Challenge 3' })).toBeInTheDocument();
    const rows = within(screen.getByLabelText('Standings')).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Ana');
    expect(rows[0]).toHaveTextContent('10');

    await user.click(screen.getByRole('button', { name: 'Undo last challenge' }));
    expect(screen.getByRole('heading', { name: 'Challenge 2' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kings held' }));

    // Settings lock once a game is under way; home shows progress.
    await user.click(screen.getByRole('button', { name: 'Setup' }));
    expect(within(screen.getByRole('group', { name: 'Points for holding the court' })).getByRole('button', { name: '1' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Resume Game' }));

    await user.click(screen.getByRole('button', { name: 'End game' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Ana leads with 20');
    await user.click(within(dialog).getByRole('button', { name: 'End game' }));
    expect(stored().king).toBeNull();
    expect(stored().results).toEqual([expect.objectContaining({ mode: 'king' })]);

    // The day leaderboard adds it up with a breakdown.
    await user.click(screen.getByRole('button', { name: 'Games' }));
    await user.click(screen.getByRole('button', { name: 'Leaderboard' }));
    expect(screen.getByRole('heading', { name: 'Ana & Ben lead' })).toBeInTheDocument();
    const board = within(screen.getByLabelText('Day leaderboard')).getAllByRole('listitem');
    expect(board[0]).toHaveTextContent('Traitors 0 · Americano 0 · King 20');
    expect(board).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Games' }));
    expect(screen.getByRole('heading', { name: 'Padel' })).toBeInTheDocument();
  });
});

describe('persistence', () => {
  it('restores roles, missions and progress after a refresh without re-dealing', async () => {
    const { user, unmount } = setup();
    await startGame(user);
    holdAndRead();
    await user.click(screen.getByRole('button', { name: /^Done/ }));
    fireEvent.pointerDown(holdButton()); // Ben is mid-hold when the page reloads
    const before = stored();
    unmount();

    render(<App passDelayMs={0} />);
    expect(card()).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ben');
    expect(screen.getByText('2 / 4')).toBeInTheDocument();
    const after = stored();
    expect(after.current!.traitorIds).toEqual(before.current!.traitorIds);
    expect(after.current!.faithfulMissionId).toBe(before.current!.faithfulMissionId);
    expect(after.current!.courtDareId).toBe(before.current!.courtDareId);
    expect(after.current!.sideDareId).toBe(before.current!.sideDareId);
  });

  it('restores a valid saved setup', () => {
    const session: Session = {
      version: 9,
      phase: 'setup',
      players: [
        { id: 'a', name: 'Ana' },
        { id: 'b', name: 'Ben' },
      ],
      traitorCount: 1,
      completedRounds: 3,
      history: { ana: { timesTraitor: 2, fairShare: 1.5, roundsPlayed: 3 } },
      previousTraitors: ['ana'],
      previousFaithfulMissionId: 'lob-lover',
      previousCourtDareId: 'replay',
      previousSideDareId: null,
      rounds: [
        { round: 1, faithfulMissionId: 'lob-lover', courtDareId: 'replay', sideDareId: null, players: ['Ana', 'Ben'], traitors: ['Ana'], winner: 'faithful' },
        { round: 2, faithfulMissionId: 'cheers', courtDareId: 'foot-fault', sideDareId: null, players: ['Ana', 'Ben'], traitors: ['Ben'], winner: 'traitors' },
        { round: 3, faithfulMissionId: 'my-bad', courtDareId: 'lost-ball', sideDareId: null, players: ['Ana', 'Ben'], traitors: ['Ana'], winner: null },
      ],
      current: null,
      americano: null,
      americanoPoints: 16,
      king: null,
      kingChallengeTo: 5,
      kingHoldPoints: 5,
      results: [],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    render(<App passDelayMs={0} />);
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('Ben')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Next Game' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Session score')).not.toBeInTheDocument();
  });

  it('shows an error screen for malformed saved data and can start fresh', async () => {
    localStorage.setItem(STORAGE_KEY, '{"version":9,"players":"oops"}');
    const user = userEvent.setup();
    render(<App passDelayMs={0} />);
    expect(screen.getByText("Saved game couldn't be loaded")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start fresh' }));
    expect(screen.getByRole('heading', { name: 'Padel' })).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
