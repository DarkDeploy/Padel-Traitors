# Padel Traitors

A mobile-first web app for playing a Traitors-style social deduction game during padel sessions. One phone is passed around and each player privately holds to view their secret role and mission.

Everything runs in the browser. There is no backend, database, account or API key — session data lives in the browser's `localStorage` on the phone running the game.

## Rules

- **Faithful** all get the same secret mission: a habit to lean into while on court (e.g. *serve down the middle*). Subtle enough to pass as normal play, but a watchful Traitor can spot the pattern.
- **Traitors** know who the other Traitors are and share a risky or silly dare (e.g. *get a point replayed*). With five or more players they get two — one for the court, one for the sideline — and pulling off either is enough.

At the end of the game the group agrees out loud on **one suspect**, then the app unmasks the Traitors, lets them guess the Faithful mission, and reveals it.

**Traitors win** only if both are true: they pulled off one of their dares, and the suspect is not a Traitor. Anything else — a Traitor named, or no dare pulled off — and the **Faithful win**.

The Faithful mission isn't scored: it's camouflage. Traitors spot it and copy it to avoid being caught; a Traitor who doesn't stands out.

## How to play

1. **Setup** — add players (tap a name to edit it, × to remove), choose the number of Traitors, tap **Start Game**.
2. **Pass the phone** — the named player presses and holds **Hold to view**; the card shows only while held. They tap **Done — pass to …**.
3. **Play** — four short games. With five or more players the app suggests a rotation (one player swaps each game, carrying on from the previous round). **Check my role** lets anyone re-read their card.
4. **End round & reveal** — the Traitors, then the Faithful mission, revealed one tap at a time. **Next Game** asks who won and deals the next round in one tap (or skip). **Scores** in the setup footer shows the session tally and every round.

On an iPhone, use Share → **Add to Home Screen** to open it full-screen like an app.

Traitor history is remembered by name, so a player who leaves and is added again later keeps their record.

### Americano

The app opens on a mode picker: **Traitors**, **Americano** or **King of the Court**. All three share the player list. Americano runs a one-court schedule with no repeated partnerships and equal matches each (3 matches for four players, otherwise one per player), a choice of 12, 16, 20 or 24 rally points per match, score entry per match (the two scores always add up to the match total) and a live standings table. Leave and resume any time; **Finish** banks it.

### King of the Court

Two kings defend the court against two challengers while everyone else queues. Each challenge is a short match (first to 3, 5 or 7, set on the setup screen); the host taps **Kings held** or **Challengers won**. Kings bank a configurable number of points each (1, 3, 5 or 10) for every challenge they see off; taking the throne scores nothing by itself. The app handles the queue, splitting returning pairs when needed so partners keep changing. **End game** banks the scores.

### Resetting

**Reset** on a game's setup screen clears only that game's rounds, scores and history. **Reset all games** on the home screen clears every game and the leaderboard. Players stay in the list either way; remove them with × on any setup screen.

### Leaderboard

Once anything has been scored, the home screen shows **Leaderboard**: every player's total for the day with a breakdown by game. Traitors rounds are worth 5 points for a win as Faithful and 10 as a Traitor (once the host has recorded who won); Americano and King of the Court count the points scored, including games still in progress.

### Fair Traitor rotation

Roles are not re-rolled independently each round. Each player has a running *fair share* — every round they play adds `traitors ÷ players` to it. Each round the players furthest below their fair share become Traitors, ties are broken with `crypto.getRandomValues`, and last round's Traitors are only picked again if every alternative is already a full assignment ahead of them (or there aren't enough other players). This keeps counts within one of each other while the line-up is stable, and close to each player's fair share when people join, leave or the Traitor count changes. Perfect equality isn't always mathematically possible (e.g. 5 players, 1 Traitor, 3 rounds). See `src/allocation.ts`.

A deal only counts towards history once every player has seen their role; abandoning a deal part-way (the ← on the handover screen) discards it.

### Privacy caveat

This is a casual game on a shared phone, not a tamper-proof system. Roles are stored in `localStorage`, so anyone with access to the browser's developer tools could find them.

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev        # start the dev server
npm test           # unit, random-action and screen tests (Vitest + jsdom); gates every deploy
npm run test:e2e   # builds, then drives the real app in Chromium at phone sizes (Playwright)
npm run test:all   # both
npm run typecheck  # TypeScript checks
npm run build      # production build into dist/
npm run preview    # serve the production build locally
```

### Tests

`npm test` runs in a few seconds and must pass before anything deploys:

- **Rules** (`*.test.ts`): fair Traitor rotation, missions and dares, the Americano schedule, King of the Court's queue and scoring, the leaderboard, resets and saved-data validation.
- **Monkey test** (`src/monkey.test.ts`): 16,000 random valid actions across all three games. After every step the saved state must still load, the leaderboard must add up, and points may only go down on an undo or reset.
- **Screens** (`src/App*.test.tsx`): whole flows tapped through the real components, including a full seven-player day.
- **Double taps** (`src/tapGuard.test.tsx`): an accidental double tap never confirms a reset, answers "Who won?", or records a match twice.
- **Hardening** (`src/hardening.test.tsx`): the same link open in two tabs, "Resume Game" only when it really resumes, names like "Constructor", autocorrect off on name boxes.
- **Edge cases** (`src/edges.test.ts`): boundaries, tie-breaks and damaged saved data, found by deliberately breaking the rules one small change at a time and adding a test for each break nothing noticed.

`npm run test:e2e` needs a browser once (`npx playwright install chromium`) and takes a few minutes. It runs the production build on emulated phones, from a 320-pixel-wide iPhone SE up to a tablet, with real touch input:

- **Role cards** (`e2e/cards.e2e.ts`): every mission and dare, with the longest names, fits each phone without being cut off.
- **Layout** (`e2e/layout.e2e.ts`): every screen and sheet on every phone: nothing off the side, no overlapping or undersized buttons, the main action reachable.
- **Touch** (`e2e/traitors.e2e.ts`, `e2e/sheets.e2e.ts`): hold-to-view with a wandering finger, sheet drags and flicks, the page lock behind sheets.
- **Games** (`e2e/games.e2e.ts`): Americano, King of the Court, the leaderboard and resets end to end.
- **Resilience** (`e2e/resilience.e2e.ts`): corrupt or outdated saved data, a browser that refuses to save, refreshes at every stage, offline play, reduced motion, colour contrast.
- **Gremlins** (`e2e/monkey.e2e.ts`): about 5,000 random taps, holds, double taps, names, sheet drags and refreshes across 16 seeded runs, some at human speed and some frantic. After every step: no errors, saved data still loads, no role card left showing, no sheet stuck open.
- **Real people** (`e2e/realworld.e2e.ts`): double taps on every button that changes the screen, a second finger during hold-to-view, an interrupted touch, unusual names, the phone turned sideways.

The app ignores taps for about a third of a second after the screen changes (`src/tapGuard.ts`), so the browser tests tap at human speed.

The app uses each phone's own system font. `E2E_FONT="DejaVu Sans" npm run test:e2e` repeats the browser tests in a much wider font to show the layouts have room to spare.

### Project layout

| Path | Purpose |
| --- | --- |
| `src/missions.ts` | The secret missions. Add one to `FAITHFUL_MISSIONS`, `COURT_DARES` or `SIDE_DARES` with a unique `id`, title and text. |
| `src/allocation.ts` | Fair Traitor selection (pure, tested). |
| `src/game.ts` | Session state transitions for all modes: players, dealing, reveal, winner, Americano matches, King of the Court challenges. |
| `src/americano.ts`, `src/king.ts`, `src/leaderboard.ts` | Americano schedule and standings, King of the Court queue and scoring, and the day leaderboard. |
| `src/storage.ts` | Saving, loading and validating the session in `localStorage`. |
| `src/random.ts` | Unbiased random numbers from `crypto.getRandomValues`. |
| `src/tapGuard.ts` | Ignores the second half of an accidental double tap. |
| `src/components/` | Screens and the confirmation dialog. |

## Deployment (GitHub Pages)

`.github/workflows/deploy.yml` tests, builds and deploys the site on every push to `main` (and can be run manually from the Actions tab).

One-time repository setup:

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or re-run the workflow). The site is published at `https://<owner>.github.io/<repository>/`.

Vite is configured with a relative base path (`base: './'`), so assets load correctly under the repository sub-path whatever its capitalisation. The app is a single page with no client-side routes, so refreshing never produces a GitHub Pages 404. Once loaded, it makes no further network requests.
