import type { RoomSnapshot } from "../../../shared/game-events";
import type { ChaosRenderer, WorldCommand, WorldViewModel } from "../../../shared/renderer-contract";

function visualPhase(phase: RoomSnapshot["phase"]): WorldViewModel["phase"] {
  switch (phase) {
    case "LOBBY": case "GAME_OVER": return phase;
    case "DICE_MOVEMENT": case "SCORE_MOVEMENT": return "MOVING";
    case "CHALLENGE_BRIEF": case "CHALLENGE_ACTIVE": case "CHALLENGE_RESULT": return "CHALLENGE";
    case "FORFEIT_DRAW": case "FORFEIT_ACTIVE": return "FORFEIT";
    default: return "TURN";
  }
}

export function toWorldViewModel(s: RoomSnapshot, colorHex: (id: string) => string): WorldViewModel {
  return {
    revision: s.revision, phase: visualPhase(s.phase), board: s.board,
    teams: s.teams.map((p) => ({ id: p.id, name: p.name, mascotId: p.color, color: colorHex(p.color), tileIndex: p.tileIndex })),
    activeTeamId: s.activeTeamId, landingTier: s.landingTier, winnerId: s.winnerId,
  };
}

/** Transient confirmations key off phase entry. Travel keys off the server's movement ID. */
export function commandsFor(s: RoomSnapshot, phaseRevision = s.revision): WorldCommand[] {
  const out: WorldCommand[] = [];
  if (s.phase === "ROLL_ACCEPTED" && s.diceResult && Number.isInteger(s.diceResult) && s.diceResult >= 1 && s.diceResult <= 6)
    out.push({ type: "ANIMATE_DIE", commandId: "die-" + phaseRevision,
      result: s.diceResult as 1 | 2 | 3 | 4 | 5 | 6, visualSeed: phaseRevision });
  const move = s.lastMove;
  if (move && s.teams.find((p) => p.id === move.teamId)?.tileIndex === move.to)
    out.push({ type: "MOVE_PAWN", commandId: "move-" + move.id, teamId: move.teamId,
      from: move.from, to: move.to, durationMs: move.durationMs });
  if (s.phase === "CHALLENGE_RESULT" && (s.outcome === "SUCCESS" || s.outcome === "FAILURE"))
    out.push({ commandId: "effect-" + phaseRevision, type: "PLAY_EFFECT", effect: s.outcome });
  if (s.phase === "GAME_OVER" && s.winnerId)
    out.push({ commandId: "win-" + phaseRevision, type: "PLAY_EFFECT", effect: "WIN" });
  return out;
}

export class WorldAdapter {
  private lastRevision = -1;
  private issued = new Set<string>();
  private primed = false;
  private reducedMotion: boolean | null = null;
  private phaseRevision = -1;
  private phase: RoomSnapshot["phase"] | null = null;

  constructor(private renderer: ChaosRenderer, private colorHex: (id: string) => string,
    private onError: (message: string) => void = () => {}) {}

  apply(s: RoomSnapshot) {
    if (s.revision <= this.lastRevision) return;
    this.lastRevision = s.revision;
    if (this.phase !== s.phase) {
      this.phaseRevision = s.revision;
      if (s.phase === "LOBBY") this.issued.clear();
      this.phase = s.phase;
    }
    const cmds = commandsFor(s, this.phaseRevision);
    if (this.reducedMotion !== s.settings.reducedMotion) {
      this.reducedMotion = s.settings.reducedMotion;
      cmds.unshift({ commandId: "motion-" + s.revision, type: "SET_REDUCED_MOTION", enabled: s.settings.reducedMotion });
    }
    for (const c of cmds) {
      if (this.issued.has(c.commandId)) continue;
      this.issued.add(c.commandId);
      if (this.primed || c.type === "SET_REDUCED_MOTION") this.safeDispatch(c);
    }
    this.primed = true;
    try { this.renderer.setViewModel(toWorldViewModel(s, this.colorHex)); }
    catch (e) { this.onError("setViewModel: " + (e as Error).message); }
  }

  resync() {
    this.primed = false;
    // Reconnection does not rewind the authoritative room revision.
  }

  private safeDispatch(c: WorldCommand) {
    try { this.renderer.dispatch(c).catch((e) => this.onError("dispatch " + c.type + ": " + e.message)); }
    catch (e) { this.onError("dispatch " + c.type + ": " + (e as Error).message); }
  }
}
