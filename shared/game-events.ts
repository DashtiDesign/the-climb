import type { ChallengeAction, ChallengePrivate, ChallengeView } from "./challenge";
import type { ForfeitAction, ForfeitReminder, ForfeitView } from "./forfeit-content";
import type { Tier, WorldBoard } from "./renderer-contract";

export const BUILD_VERSION = "2.0.0";
export const STEP_DELTA: Record<Tier, number> = { GREEN: 1, YELLOW: 2, RED: 3 };
export const MOVE_MS_PER_STEP = 380;
export const MOVE_MS_PER_STEP_REDUCED = 120;
export type Phase = "LOBBY" | "WAITING_FOR_ROLL" | "ROLL_ACCEPTED" | "DICE_MOVEMENT"
  | "CHALLENGE_BRIEF" | "CHALLENGE_ACTIVE" | "CHALLENGE_RESULT" | "SCORE_MOVEMENT"
  | "FORFEIT_DRAW" | "FORFEIT_ACTIVE" | "TURN_END" | "GAME_OVER";
export type Outcome = "SUCCESS" | "FAILURE" | "VOID";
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

export interface Team {
  id: string;
  name: string;
  color: PawnColorId;
  memberCount?: number;
  tileIndex: number;
}
export interface Settings { reducedMotion: boolean; highContrast: boolean; muted: boolean; volume?: number }
/** TV volume when a room has not set one (older saves too). */
export const DEFAULT_VOLUME = 0.7;
/** Sounds the host can play on the TV from the soundboard. */
export const SOUNDBOARD = ["drumroll", "applause", "aww", "ding"] as const;
export type SoundboardSound = (typeof SOUNDBOARD)[number];
export interface TimerView {
  status: "IDLE" | "RUNNING" | "PAUSED" | "EXPIRED";
  durationMs: number;
  remainingMs: number;
  endsAt: number | null;
}
export interface Movement {
  id: string;
  teamId: string;
  from: number;
  to: number;
  kind: "DICE" | "SCORE" | "ADJUST";
  durationMs: number;
}
export interface RoomSnapshot {
  schemaVersion: 2;
  buildVersion: string;
  roomCode: string;
  revision: number;
  phase: Phase;
  paused: boolean;
  serverNow: number;
  settings: Settings;
  board: WorldBoard;
  teams: Team[];
  turnOrder: string[];
  activeTeamId: string | null;
  turnNumber: number;
  round: number;
  diceResult: number | null;
  diceOrigin: number | null;
  landingIndex: number | null;
  landingTier: Tier | null;
  lastMove: Movement | null;
  challenge: ChallengeView | null;
  timer: TimerView;
  outcome: Outcome | null;
  forfeit: ForfeitView | null;
  reminders: ForfeitReminder[];
  winnerId: string | null;
  phaseEndsAt: number | null;
}
export interface HostSnapshot extends RoomSnapshot {
  privateChallenge: ChallengePrivate | null;
  disabledCardIds: string[];
  canUndo: boolean;
}
export type HostCommand =
  | { type: "team-upsert"; teamId?: string; name: string; color?: PawnColorId; memberCount?: number }
  | { type: "team-remove"; teamId: string }
  | { type: "team-reorder"; teamIds: string[] }
  | { type: "settings"; reducedMotion?: boolean; highContrast?: boolean; muted?: boolean; volume?: number }
  | { type: "configure-deck"; disabledCardIds: string[] }
  | { type: "start" | "challenge-start" | "challenge-replace" | "challenge-skip" | "next-team" | "pause" | "resume" | "undo" | "end" | "restart" }
  | { type: "submit-roll"; value: number }
  | { type: "timer-control"; action: "START" | "PAUSE" | "RESET" }
  | { type: "challenge-action"; control: ChallengeAction }
  | { type: "challenge-resolve"; outcome: "SUCCESS" | "FAILURE" }
  | { type: "forfeit-action"; control: ForfeitAction }
  | { type: "adjust-position"; teamId: string; tileIndex: number };
export interface IntentMeta { revision: number; intentId: string }
export type AckResponse<T = unknown> = { ok: true; data?: T; duplicate?: boolean } | { ok: false; error: string };
