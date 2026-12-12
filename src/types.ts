import type { AmericanoState } from './americano';

export type Role = 'faithful' | 'traitor';

export interface Player {
  id: string;
  name: string;
}

/** A secret mission. Faithful and Traitors draw from separate lists. */
export interface Mission {
  id: string;
  title: string;
  text: string;
}

/** Per-player record used by the fair rotation algorithm. */
export interface PlayerHistory {
  /** Rounds this player has been a Traitor. */
  timesTraitor: number;
  /**
   * The Traitor assignments this player would have had under a perfectly even
   * split: each round played adds traitorCount / playerCount.
   */
  fairShare: number;
  roundsPlayed: number;
}

/** Keyed by normalised player name, so a player who leaves and rejoins keeps their record. */
export type TraitorHistory = Record<string, PlayerHistory>;

export interface CurrentRound {
  round: number;
  faithfulMissionId: string;
  /** The Traitors' dare to do while playing. */
  courtDareId: string;
  /** A second dare doable from the sideline; only dealt when someone sits out (5+ players). Either counts. */
  sideDareId: string | null;
  /** Player ids in the order the phone is passed. */
  order: string[];
  traitorIds: string[];
  /** Index into `order` of the player currently holding the phone. */
  revealIndex: number;
  /** Whether the current player has looked at their card yet (enables "Done"). */
  viewed: boolean;
}

export type Winner = 'faithful' | 'traitors';

/** A finished round, kept for the session history shown at each reveal. */
export interface RoundRecord {
  round: number;
  faithfulMissionId: string;
  courtDareId: string;
  sideDareId: string | null;
  /** Display names of the Traitors. */
  traitors: string[];
  winner: Winner | null;
}

/** setup → dealing → playing → revealed → (next round) dealing …; americano is a side mode from setup. */
export type Phase = 'setup' | 'dealing' | 'playing' | 'revealed' | 'americano';

export interface Session {
  version: 7;
  phase: Phase;
  players: Player[];
  traitorCount: number;
  completedRounds: number;
  history: TraitorHistory;
  /** Normalised names of the Traitors from the last completed round. */
  previousTraitors: string[];
  previousFaithfulMissionId: string | null;
  previousCourtDareId: string | null;
  previousSideDareId: string | null;
  /** Finished rounds, oldest first. */
  rounds: RoundRecord[];
  current: CurrentRound | null;
  /** An Americano in progress (or finished and not yet cleared). */
  americano: AmericanoState | null;
}
