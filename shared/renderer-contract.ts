/** Visual integration boundary. The game supplies every position and movement endpoint. */
export const RENDERER_CONTRACT_VERSION = "2.0.0" as const;

export type Tier = "GREEN" | "YELLOW" | "RED";
export type TileKind = "START" | Tier | "FINISH";
export type BiomeId = "MEADOWS" | "DESERT" | "JUNGLE" | "SNOW" | "VOLCANO" | "SKY_KINGDOM";
export interface BoardPoint { x: number; y: number; z: number; biome: BiomeId }
export interface WorldBoard {
  finishIndex: number;
  tileCount: number;
  tiles: TileKind[];
  positions: BoardPoint[];
}
export interface WorldTeamView {
  id: string;
  name: string;
  color: string;
  mascotId: string;
  tileIndex: number;
}
export interface WorldViewModel {
  revision: number;
  phase: "LOBBY" | "TURN" | "MOVING" | "CHALLENGE" | "FORFEIT" | "GAME_OVER";
  board: WorldBoard;
  teams: WorldTeamView[];
  activeTeamId: string | null;
  landingTier: Tier | null;
  winnerId: string | null;
}

export type WorldCommand =
  | { commandId: string; type: "ANIMATE_DIE"; result: 1 | 2 | 3 | 4 | 5 | 6; visualSeed: number }
  | { commandId: string; type: "MOVE_PAWN"; teamId: string; from: number; to: number; durationMs: number }
  | { commandId: string; type: "FOCUS_TILE"; tileIndex: number }
  | { commandId: string; type: "PLAY_EFFECT"; effect: "SUCCESS" | "FAILURE" | "WIN" }
  | { commandId: string; type: "SET_REDUCED_MOTION"; enabled: boolean }
  | { commandId: string; type: "RESET_CAMERA" };
export type WorldEvent =
  | { type: "WORLD_READY"; contractVersion: typeof RENDERER_CONTRACT_VERSION; capabilities: string[] }
  | { type: "COMMAND_COMPLETE"; commandId: string }
  | { type: "COMMAND_REJECTED"; commandId: string; reason: string }
  | { type: "WORLD_ERROR"; recoverable: boolean; message: string };
export interface ChaosRenderer {
  mount(element: HTMLElement, options: {
    assetBaseUrl: string;
    reducedMotion: boolean;
    quality: "LOW" | "MEDIUM" | "HIGH";
    onEvent: (event: WorldEvent) => void;
  }): Promise<void>;
  setViewModel(model: WorldViewModel): void;
  dispatch(command: WorldCommand): Promise<void>;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}
