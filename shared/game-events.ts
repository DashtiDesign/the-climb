import type { Tier } from "./renderer-contract";

export const BUILD_VERSION = "1.0.0";
export const BOARD_LENGTH = 24;
export const FINISH_TILE = 23;
export const MIN_PLAYERS_DEFAULT = 3;
export const MAX_PLAYERS = 8;
export const RECONNECT_GRACE_MS = 30_000;
/** Pawn movement pacing, shared by server timers and the renderer adapter. */
export const MOVE_MS_PER_STEP = 380;
export const MOVE_MS_PER_STEP_REDUCED = 120;

export type Phase =
  | "LOBBY"
  | "STARTING"
  | "TURN_INTRO"
  | "WAITING_FOR_ROLL"
  | "ROLLING"
  | "MOVING"
  | "MINIGAME_BRIEF"
  | "MINIGAME_ACTIVE"
  | "MINIGAME_RESULT"
  | "FORFEIT_DRAW"
  | "FORFEIT_DECISION"
  | "FORFEIT_ACTIVE"
  | "TURN_END"
  | "GAME_OVER";

export type MiniGameOutcome = "SUCCESS" | "FAILURE" | "VOID";

export const PAWN_COLORS = [
  { id: "lime", name: "Lime", animal: "Frog", hex: "#7CFF4F" },
  { id: "flame", name: "Flame", animal: "Dragon", hex: "#FF4D4D" },
  { id: "gold", name: "Gold", animal: "Chick", hex: "#FFC83D" },
  { id: "sky", name: "Sky", animal: "Penguin", hex: "#4FC3FF" },
  { id: "violet", name: "Violet", animal: "Cat", hex: "#B57BFF" },
  { id: "pink", name: "Bubblegum", animal: "Axolotl", hex: "#FF7AC8" },
  { id: "tangerine", name: "Tangerine", animal: "Tiger", hex: "#FF9A3D" },
  { id: "mint", name: "Mint", animal: "Bunny", hex: "#5EF2C9" },
] as const;
export type PawnColorId = (typeof PAWN_COLORS)[number]["id"];

export interface PlayerState {
  id: string;
  name: string;
  color: PawnColorId;
  tileIndex: number;
  connected: boolean;
  ready: boolean;
  finished: boolean;
}

export interface MajorityRoundView {
  round: number; // 0-based
  totalRounds: number;
  question: string;
  a: string;
  b: string;
  deadline: number; // epoch ms
  votesIn: number;
  votersExpected: number;
  activeGuessed: boolean;
  reveal: null | { majority: "a" | "b"; aVotes: number; bVotes: number; guess: "a" | "b" | null; matched: boolean };
  matches: number;
  needed: number;
}

export interface OngoingForfeit {
  playerId: string;
  forfeitId: string;
  name: string;
}

export interface RoomSnapshot {
  schemaVersion: 1;
  buildVersion: string;
  revision: number;
  roomCode: string;
  phase: Phase;
  paused: boolean;
  pauseRequestedBy: string | null;
  serverNow: number;
  settings: {
    contentMode: "GREEN_ONLY" | "MIXED";
    boardLength: 24;
    reducedMotion: boolean;
    highContrast: boolean;
    muted: boolean;
  };
  board: Array<"START" | Tier | "FINISH">;
  players: PlayerState[];
  turnOrder: string[];
  turnNumber: number;
  activePlayerId: string | null;
  diceResult: number | null;
  lastMove: { turnNumber: number; playerId: string; from: number; to: number } | null;
  landingTier: Tier | null;
  activeMiniGame: { id: string; difficulty: Tier; attempt: number; startedAt: number | null } | null;
  miniGameProgress: string | null;
  majority: MajorityRoundView | null;
  miniGameResult: MiniGameOutcome | null;
  activeForfeitId: string | null;
  forfeitDeclined: string[]; // consent cards declined this turn
  ongoingForfeits: OngoingForfeit[];
  winnerId: string | null;
  pendingWinnerId: string | null;
  continueForFun: boolean;
  minPlayers: number;
  phaseEndsAt: number | null;
  notice: string | null;
  /** The player whose phone has host controls. First joiner by default. */
  hostPlayerId: string | null;
  /** Status reported by the big-screen page (TV browser). */
  screen: { connected: boolean; renderer: "unknown" | "loading" | "3d" | "2d"; detail: string };
}

export interface IntentBase {
  roomCode: string;
  playerId?: string;
  intentId: string;
  revision?: number;
}

/** Events the client may emit. Payloads are validated on the server. */
export interface ClientIntents {
  "screen:create": Record<string, never>;
  "screen:reclaim": { roomCode: string; screenToken: string };
  "screen:status": { renderer: "loading" | "3d" | "2d"; detail: string };
  "room:join": { roomCode: string; name: string; color: PawnColorId };
  "room:rejoin": { roomCode: string; playerId: string; token: string };
  "room:watch": { roomCode: string };
  "room:colors": { roomCode: string };
  "player:ready": IntentBase & { ready: boolean };
  "player:request-pause": IntentBase;
  "host:settings": IntentBase & { contentMode?: "GREEN_ONLY" | "MIXED"; reducedMotion?: boolean; highContrast?: boolean; muted?: boolean };
  "game:start": IntentBase;
  "turn:roll": IntentBase;
  "minigame:start": IntentBase;
  "minigame:input": IntentBase & { progress?: string; vote?: "a" | "b" };
  "minigame:result": IntentBase & { outcome: MiniGameOutcome; detail?: string };
  "forfeit:accept": IntentBase & { accept: boolean };
  "host:complete-forfeit": IntentBase;
  "host:skip-content": IntentBase;
  "host:retry-minigame": IntentBase;
  "host:skip-turn": IntentBase;
  "host:roll-for-player": IntentBase;
  "host:pause": IntentBase;
  "host:resume": IntentBase;
  "host:kick": IntentBase & { targetId: string };
  "host:transfer": IntentBase & { targetId: string };
  "host:play-again": IntentBase;
  "host:continue-for-fun": IntentBase;
  "host:debug": IntentBase & { action: "FORCE_SUCCESS" | "FORCE_FAILURE" | "JUMP_NEAR_FINISH" | "FORCE_TIER_RED" | "FORCE_TIER_GREEN" };
  "host:end-game": IntentBase;
}

export type AckResponse<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

export interface RoomEventPayload {
  type: string;
  at: number;
  data?: Record<string, unknown>;
}
