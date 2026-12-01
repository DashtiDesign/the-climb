/**
 * Frozen integration contract between Claude Code (game, network, UI) and
 * GPT Astra (Three.js world). Version 1.0.0. Any change requires a version
 * bump and a coordinated update on both sides. See PRD section 12.
 *
 * The renderer must not import anything else from /shared, /server, the app
 * store, the Socket.IO client, or /content.
 */
export const RENDERER_CONTRACT_VERSION = "1.0.0" as const;

export type Tier = "GREEN" | "RED";

export interface WorldPlayerView {
  id: string;
  name: string;
  color: string;
  tileIndex: number;
  isActive: boolean;
  isConnected: boolean;
}

export interface WorldViewModel {
  revision: number;
  phase:
    | "LOBBY"
    | "TURN_INTRO"
    | "WAITING_FOR_ROLL"
    | "ROLLING"
    | "MOVING"
    | "MINIGAME"
    | "FORFEIT"
    | "GAME_OVER";
  board: {
    tileCount: number;
    tileTiers: Array<"START" | Tier | "FINISH">;
  };
  players: WorldPlayerView[];
  activePlayerId: string | null;
  landingTier: Tier | null;
  winnerId: string | null;
}

export type WorldCommand =
  | { commandId: string; type: "ANIMATE_DIE"; result: 1 | 2 | 3 | 4 | 5 | 6; visualSeed: number }
  | { commandId: string; type: "MOVE_PAWN"; playerId: string; from: number; to: number; durationMs: number }
  | { commandId: string; type: "FOCUS_TILE"; tileIndex: number }
  | { commandId: string; type: "PLAY_EFFECT"; effect: "SUCCESS" | "FAILURE" | "WIN" }
  | { commandId: string; type: "SET_REDUCED_MOTION"; enabled: boolean }
  | { commandId: string; type: "RESET_CAMERA" };

export type WorldEvent =
  | { type: "WORLD_READY"; contractVersion: "1.0.0"; capabilities: string[] }
  | { type: "COMMAND_COMPLETE"; commandId: string }
  | { type: "COMMAND_REJECTED"; commandId: string; reason: string }
  | { type: "INTENT_ROLL"; intentId: string }
  | { type: "WORLD_ERROR"; recoverable: boolean; message: string };

export interface ChaosRenderer {
  mount(
    element: HTMLElement,
    options: {
      assetBaseUrl: string;
      reducedMotion: boolean;
      quality: "LOW" | "MEDIUM" | "HIGH";
      onEvent: (event: WorldEvent) => void;
    }
  ): Promise<void>;
  setViewModel(model: WorldViewModel): void;
  dispatch(command: WorldCommand): Promise<void>;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}
