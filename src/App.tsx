import { useLayoutEffect, useRef, useState } from 'react';
import * as game from './game';
import { clearSession, loadSession, saveSession, STORAGE_KEY } from './storage';
import { armTapGuard, installTapGuard } from './tapGuard';
import type { Mode, Session } from './types';
import ConfirmDialog from './components/ConfirmDialog';
import CorruptDataScreen from './components/CorruptDataScreen';
import { useEffect } from 'react';
import AmericanoScreen from './components/AmericanoScreen';
import AmericanoSetupScreen from './components/AmericanoSetupScreen';
import HomeScreen from './components/HomeScreen';
import KingScreen from './components/KingScreen';
import KingSetupScreen from './components/KingSetupScreen';
import LeaderboardScreen from './components/LeaderboardScreen';
import { kingStandings } from './king';
import { dayLeaderboard, hasDayPoints } from './leaderboard';
import { nextMatchIndex, schedule } from './americano';
import HandoverScreen from './components/HandoverScreen';
import PickPlayerScreen from './components/PickPlayerScreen';
import PlayingScreen from './components/PlayingScreen';
import RoleCard from './components/RoleCard';
import RoundRevealScreen from './components/RoundRevealScreen';
import { rotation } from './rotation';
import SetupScreen from './components/SetupScreen';
import WhoWonSheet from './components/WhoWonSheet';

type Dialog =
  | 'next'
  | 'leave'
  | 'abandon'
  | 'reveal'
  | 'endking'
  | 'reset-all'
  | 'reset-traitors'
  | 'reset-americano'
  | 'reset-king'
  | null;

const RESET_COPY = {
  'reset-all': {
    title: 'Reset all games?',
    body: "Every game's scores and the leaderboard will be cleared. Players stay.",
    confirm: 'Reset all',
  },
  'reset-traitors': {
    title: 'Reset Traitors?',
    body: "Its rounds, scores and Traitor history will be cleared. Other games aren't affected.",
    confirm: 'Reset',
  },
  'reset-americano': {
    title: 'Reset Americano?',
    body: "Its matches and scores will be cleared. Other games aren't affected.",
    confirm: 'Reset',
  },
  'reset-king': {
    title: 'Reset King of the Court?',
    body: "Its challenges and scores will be cleared. Other games aren't affected.",
    confirm: 'Reset',
  },
} as const;

/** Re-checking a role after dealing: first pick a name, then hold to view. Never persisted. */
type Recheck = { step: 'pick' } | { step: 'view'; playerId: string; viewed: boolean } | null;

interface AppProps {
  /** Delay before "Hold to view" works, so a stray tap can't flash the next player's card. */
  passDelayMs?: number;
}

export default function App({ passDelayMs = 600 }: AppProps) {
  const [initial] = useState(loadSession);
  const [corrupt, setCorrupt] = useState(initial.status === 'corrupt');
  const [session, setSession] = useState<Session>(() =>
    initial.status === 'ok' ? initial.session : game.createSession(),
  );
  const [saveFailed, setSaveFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [recheck, setRecheck] = useState<Recheck>(null);
  const [showBoard, setShowBoard] = useState(false);

  // The ref always holds the latest session so rapid repeated taps see the state
  // left by the previous tap, and the phase guards in game.ts turn repeats into no-ops.
  const latest = useRef(session);

  function update(change: (s: Session) => Session) {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setSaveFailed(!saveSession(next));
    setSession(next);
  }

  function apply(change: (s: Session) => game.Result): string | null {
    const result = change(latest.current);
    if (result.error !== undefined) return result.error;
    update(() => result.session);
    return null;
  }

  function resetSession() {
    clearSession();
    const fresh = game.createSession();
    latest.current = fresh;
    setSession(fresh);
    setSaveFailed(false);
    setCorrupt(false);
    setRecheck(null);
    setShowBoard(false);
    setDialog(null);
  }

  // The same link opened twice gives two copies of the app sharing one saved game.
  // A copy left in the background must never carry on from what it remembers and
  // overwrite newer play, so it re-reads the saved game whenever it comes back to
  // the front, and whenever another copy saves.
  const savingWorks = useRef(true);
  savingWorks.current = !saveFailed;
  useEffect(() => {
    const catchUp = () => {
      // If this browser is refusing to save, what is in memory is the only copy.
      if (!savingWorks.current) return;
      const loaded = loadSession();
      if (loaded.status !== 'ok') return;
      if (JSON.stringify(loaded.session) === JSON.stringify(latest.current)) return;
      latest.current = loaded.session;
      setSession(loaded.session);
      setCorrupt(false);
      setDialog(null);
      setRecheck(null);
      setShowBoard(false);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') catchUp();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === STORAGE_KEY) catchUp();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', catchUp);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', catchUp);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Whenever a tap changes what is under the finger, ignore taps for a moment
  // so an accidental double tap can't press the thing that has just appeared.
  useEffect(installTapGuard, []);
  const underFinger = [
    session.phase,
    showBoard,
    recheck?.step,
    session.players.length,
    session.current?.revealIndex,
    session.americano?.results.filter((r) => r !== null).length,
    session.king?.log.length,
  ].join('|');
  const firstRender = useRef(true);
  useLayoutEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else armTapGuard();
  }, [underFinger]);

  // Theme the whole page by mode so the Americano screens get their own look.
  const mode =
    session.phase === 'americano' || session.phase === 'americano-setup'
      ? 'americano'
      : session.phase === 'king' || session.phase === 'king-setup'
        ? 'king'
        : session.phase === 'home'
          ? 'home'
          : 'traitors';
  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

  if (corrupt) return <CorruptDataScreen onStartFresh={resetSession} />;

  const { current } = session;
  const nameOf = (id: string) => session.players.find((p) => p.id === id)?.name ?? '';
  const cardFor = (playerId: string) => {
    const role = game.roleOf(session, playerId);
    return (
      <RoleCard
        role={role}
        faithfulMissionId={current!.faithfulMissionId}
        courtDareId={current!.courtDareId}
        sideDareId={current!.sideDareId}
        fellowTraitors={role === 'traitor' ? game.traitorNames(session).filter((n) => n !== nameOf(playerId)) : []}
      />
    );
  };

  let screen;
  if (session.phase === 'home' && showBoard) {
    screen = <LeaderboardScreen rows={dayLeaderboard(session)} onClose={() => setShowBoard(false)} />;
  } else if (session.phase === 'home') {
    const am = session.americano;
    const amIndex = am ? nextMatchIndex(am) : -1;
    screen = (
      <HomeScreen
        traitorsStatus={session.completedRounds > 0 ? `${session.completedRounds} round${session.completedRounds > 1 ? 's' : ''} played` : null}
        americanoStatus={am && amIndex !== -1 && amIndex > 0 ? `Match ${amIndex + 1} of ${schedule(am.playerIds.length).length}` : null}
        kingStatus={game.kingInProgress(session) ? `Challenge ${session.king!.log.length + 1} in progress` : null}
        onLeaderboard={hasDayPoints(session) ? () => setShowBoard(true) : null}
        onReset={game.hasGameData(session) ? () => setDialog('reset-all') : null}
        onChoose={(m) => update((s) => game.chooseMode(s, m))}
      />
    );
  } else if (session.phase === 'americano-setup') {
    screen = (
      <AmericanoSetupScreen
        session={session}
        onAdd={(name) => apply((s) => game.addPlayer(s, name))}
        onRename={(id, name) => apply((s) => game.renamePlayer(s, id, name))}
        onRemove={(id) => update((s) => game.removePlayer(s, id))}
        onPoints={(n) => update((s) => game.setAmericanoPoints(s, n))}
        onStart={() => apply((s) => game.startAmericano(s))}
        onHome={() => update(game.goHome)}
        onReset={() => setDialog('reset-americano')}
      />
    );
  } else if (session.phase === 'king-setup') {
    screen = (
      <KingSetupScreen
        session={session}
        onAdd={(name) => apply((s) => game.addPlayer(s, name))}
        onRename={(id, name) => apply((s) => game.renamePlayer(s, id, name))}
        onRemove={(id) => update((s) => game.removePlayer(s, id))}
        onOptions={(options) => update((s) => game.setKingOptions(s, options))}
        onStart={() => apply((s) => game.startKing(s))}
        onHome={() => update(game.goHome)}
        onReset={() => setDialog('reset-king')}
      />
    );
  } else if (session.phase === 'king' && session.king) {
    screen = (
      <KingScreen
        state={session.king}
        nameOf={nameOf}
        onRecord={(outcome) => update((s) => game.recordChallenge(s, outcome))}
        onUndo={() => update(game.undoChallenge)}
        onEnd={() => setDialog('endking')}
        onExit={() => update(game.returnToSetup)}
      />
    );
  } else if (session.phase === 'dealing' && current) {
    const player = game.currentPlayer(session)!;
    const i = current.revealIndex;
    const nextId = current.order[i + 1];
    screen = (
      <HandoverScreen
        key={`deal-${current.round}-${i}`}
        name={player.name}
        progress={`${i + 1} / ${current.order.length}`}
        viewed={current.viewed}
        doneLabel={nextId ? `Done — pass to ${nameOf(nextId)}` : 'Done — start playing'}
        delayMs={passDelayMs}
        card={cardFor(player.id)}
        onViewed={() => update(game.markViewed)}
        onDone={() => {
          if (!nextId) navigator.vibrate?.([20, 40, 20]); // everyone's in
          update(game.passPhone);
        }}
        cornerLabel="Setup"
        onCorner={() => setDialog('abandon')}
      />
    );
  } else if (session.phase === 'playing' && current) {
    if (recheck?.step === 'pick') {
      screen = (
        <PickPlayerScreen
          players={current.order.map((id) => ({ id, name: nameOf(id) }))}
          onPick={(playerId) => setRecheck({ step: 'view', playerId, viewed: false })}
          onCancel={() => setRecheck(null)}
        />
      );
    } else if (recheck?.step === 'view') {
      screen = (
        <HandoverScreen
          key={`check-${recheck.playerId}`}
          name={nameOf(recheck.playerId)}
          viewed={recheck.viewed}
          doneLabel="Done"
          delayMs={passDelayMs}
          card={cardFor(recheck.playerId)}
          onViewed={() => setRecheck({ ...recheck, viewed: true })}
          onDone={() => setRecheck(null)}
          cornerLabel="Back"
          onCorner={() => setRecheck(null)}
        />
      );
    } else {
      screen = (
        <PlayingScreen
          round={current.round}
          games={rotation(current.order.map(nameOf), current.round)}
          onCheckRole={() => setRecheck({ step: 'pick' })}
          onEndRound={() => setDialog('reveal')}
        />
      );
    }
  } else if (session.phase === 'americano' && session.americano) {
    screen = (
      <AmericanoScreen
        state={session.americano}
        nameOf={nameOf}
        onRecord={(pts) => update((s) => game.recordMatch(s, pts))}
        onUndo={() => update(game.undoMatch)}
        onFinish={() => update(game.finishAmericano)}
        onExit={() => update(game.returnToSetup)}
      />
    );
  } else if (session.phase === 'revealed' && current) {
    screen = (
      <RoundRevealScreen
        round={current.round}
        faithfulMissionId={current.faithfulMissionId}
        courtDareId={current.courtDareId}
        sideDareId={current.sideDareId}
        traitors={game.traitorNames(session)}
        traitorCounts={game.traitorNames(session).map((n) => game.timesTraitor(session, n))}
        onNextGame={() => setDialog('next')}
        onEditPlayers={() => setDialog('leave')}
      />
    );
  } else {
    screen = (
      <SetupScreen
        session={session}
        onAdd={(name) => apply((s) => game.addPlayer(s, name))}
        onRename={(id, name) => apply((s) => game.renamePlayer(s, id, name))}
        onRemove={(id) => update((s) => game.removePlayer(s, id))}
        onTraitorCount={(n) => update((s) => game.setTraitorCount(s, n))}
        onStart={() => apply((s) => game.startRound(s))}
        onHome={() => update(game.goHome)}
        onReset={() => setDialog('reset-traitors')}
        scores={game.scores(session)}
      />
    );
  }

  return (
    <>
      {saveFailed && (
        <p className="banner" role="status">
          Not saving on this browser — keep this tab open.
        </p>
      )}
      {screen}
      {dialog === 'reveal' && (
        <ConfirmDialog
          title="End round and reveal?"
          confirmLabel="Reveal"
          onConfirm={() => {
            setDialog(null);
            update(game.revealRound);
          }}
          onCancel={() => setDialog(null)}
        >
          First, agree out loud on one suspect.
        </ConfirmDialog>
      )}
      {(dialog === 'next' || dialog === 'leave') && current && (
        // Asked on the way out of every reveal, so the last round of the day is scored too.
        <WhoWonSheet
          round={current.round}
          onPick={(winner) => {
            setDialog(null);
            if (dialog === 'next') apply((s) => game.startRound(game.setWinner(s, winner)));
            else update((s) => game.returnToSetup(game.setWinner(s, winner)));
          }}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog === 'endking' && session.king && (
        <ConfirmDialog
          title="End the game?"
          confirmLabel="End game"
          onConfirm={() => {
            setDialog(null);
            update(game.finishKing);
          }}
          onCancel={() => setDialog(null)}
        >
          {(() => {
            const [first] = kingStandings(session.king);
            return `${nameOf(first.id)} leads with ${first.points}. Scores go to the leaderboard.`;
          })()}
        </ConfirmDialog>
      )}
      {dialog === 'abandon' && (
        <ConfirmDialog
          title="Abandon this deal?"
          confirmLabel="Abandon"
          danger
          onConfirm={() => {
            setDialog(null);
            update(game.returnToSetup);
          }}
          onCancel={() => setDialog(null)}
        >
          Roles will be dealt again.
        </ConfirmDialog>
      )}
      {dialog && dialog in RESET_COPY && (
        <ConfirmDialog
          title={RESET_COPY[dialog as keyof typeof RESET_COPY].title}
          confirmLabel={RESET_COPY[dialog as keyof typeof RESET_COPY].confirm}
          danger
          onConfirm={() => {
            setDialog(null);
            if (dialog === 'reset-all') update(game.resetAll);
            else update((s) => game.resetMode(s, dialog.slice('reset-'.length) as Mode));
          }}
          onCancel={() => setDialog(null)}
        >
          {RESET_COPY[dialog as keyof typeof RESET_COPY].body}
        </ConfirmDialog>
      )}
    </>
  );
}
