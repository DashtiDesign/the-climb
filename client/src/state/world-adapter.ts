import type { RoomSnapshot } from "../../../shared/game-events";
import { MOVE_MS_PER_STEP, MOVE_MS_PER_STEP_REDUCED } from "../../../shared/game-events";
import type { ChaosRenderer, WorldCommand, WorldViewModel } from "../../../shared/renderer-contract";

/** Pure translation from the authoritative room snapshot to the renderer view model. */
export function toWorldViewModel(s: RoomSnapshot, colorHex: (id: string) => string): WorldViewModel {
  const phase: WorldViewModel["phase"] = (() => {
    switch (s.phase) {
      case "LOBBY":
      case "STARTING":
        return "LOBBY";
      case "TURN_INTRO":
      case "TURN_END":
        return "TURN_INTRO";
      case "WAITING_FOR_ROLL":
        return "WAITING_FOR_ROLL";
      case "ROLLING":
        return "ROLLING";
      case "MOVING":
        return "MOVING";
      case "MINIGAME_BRIEF":
      case "MINIGAME_ACTIVE":
      case "MINIGAME_RESULT":
        return "MINIGAME";
      case "FORFEIT_DRAW":
      case "FORFEIT_DECISION":
      case "FORFEIT_ACTIVE":
        return "FORFEIT";
      case "GAME_OVER":
        return "GAME_OVER";
    }
  })();
  return {
    revision: s.revision,
    phase,
    board: { tileCount: s.board.length, tileTiers: [...s.board] },
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: colorHex(p.color),
      tileIndex: p.tileIndex,
      isActive: p.id === s.activePlayerId,
      isConnected: p.connected,
    })),
    activePlayerId: s.activePlayerId,
    landingTier: s.landingTier,
    winnerId: s.winnerId,
  };
}

/** Visual commands implied by a snapshot. IDs are stable so replays dedupe. */
export function commandsFor(s: RoomSnapshot): WorldCommand[] {
  const out: WorldCommand[] = [];
  const t = s.turnNumber;
  if (s.phase === "TURN_INTRO" && s.activePlayerId) {
    const p = s.players.find((x) => x.id === s.activePlayerId);
    if (p) out.push({ commandId: `focus-${t}`, type: "FOCUS_TILE", tileIndex: p.tileIndex });
  }
  if (s.phase === "ROLLING" && s.diceResult)
    out.push({
      commandId: `die-${t}`,
      type: "ANIMATE_DIE",
      result: s.diceResult as 1 | 2 | 3 | 4 | 5 | 6,
      visualSeed: (t * 7919 + s.diceResult * 31) % 100000,
    });
  if (s.phase === "MOVING" && s.lastMove && s.lastMove.turnNumber === t) {
    const steps = s.lastMove.to - s.lastMove.from;
    out.push({
      commandId: `move-${t}`,
      type: "MOVE_PAWN",
      playerId: s.lastMove.playerId,
      from: s.lastMove.from,
      to: s.lastMove.to,
      durationMs: steps * (s.settings.reducedMotion ? MOVE_MS_PER_STEP_REDUCED : MOVE_MS_PER_STEP),
    });
  }
  if (s.phase === "MINIGAME_RESULT" && (s.miniGameResult === "SUCCESS" || s.miniGameResult === "FAILURE"))
    out.push({
      commandId: `effect-${t}-${s.activeMiniGame?.attempt ?? 0}`,
      type: "PLAY_EFFECT",
      effect: s.miniGameResult,
    });
  if (s.phase === "GAME_OVER" && s.winnerId)
    out.push({ commandId: `win-${s.winnerId}-${t}`, type: "PLAY_EFFECT", effect: "WIN" });
  return out;
}

/**
 * Feeds snapshots to a renderer. Rules (PRD 12.1):
 *  - snapshots are applied in revision order, stale ones are dropped
 *  - each command ID is dispatched at most once
 *  - the first snapshot after mount (or reconnect) snaps without replaying animations
 *  - renderer failures never block game progress; they are reported via onError
 */
export class WorldAdapter {
  private lastRevision = -1;
  private issued = new Set<string>();
  private primed = false;
  private reducedMotion: boolean | null = null;

  constructor(
    private renderer: ChaosRenderer,
    private colorHex: (id: string) => string,
    private onError: (message: string) => void = () => {}
  ) {}

  apply(s: RoomSnapshot) {
    if (s.revision <= this.lastRevision) return;
    this.lastRevision = s.revision;
    const cmds = commandsFor(s);
    if (this.reducedMotion !== s.settings.reducedMotion) {
      this.reducedMotion = s.settings.reducedMotion;
      cmds.unshift({ commandId: `rm-${s.settings.reducedMotion}-${s.revision}`, type: "SET_REDUCED_MOTION", enabled: s.settings.reducedMotion });
    }
    for (const c of cmds) {
      if (this.issued.has(c.commandId)) continue;
      this.issued.add(c.commandId);
      // On the first snapshot only the reduced-motion setting is sent; animations are skipped.
      if (!this.primed && c.type !== "SET_REDUCED_MOTION") continue;
      this.safeDispatch(c);
    }
    this.primed = true;
    try {
      this.renderer.setViewModel(toWorldViewModel(s, this.colorHex));
    } catch (e) {
      this.onError(`setViewModel threw: ${(e as Error).message}`);
    }
  }

  /** After a reconnect, force the next snapshot to snap rather than animate. */
  resync() {
    this.primed = false;
    this.lastRevision = -1;
  }

  private safeDispatch(c: WorldCommand) {
    try {
      this.renderer.dispatch(c).catch((e) => this.onError(`dispatch ${c.type} rejected: ${e?.message ?? e}`));
    } catch (e) {
      this.onError(`dispatch ${c.type} threw: ${(e as Error).message}`);
    }
  }
}
