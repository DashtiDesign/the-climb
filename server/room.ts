import type { ContentBundle, ForfeitDefinition, MiniGameDefinition } from "../shared/content-schema";
import {
  BUILD_VERSION,
  FINISH_TILE,
  MAX_PLAYERS,
  RECONNECT_GRACE_MS,
  MOVE_MS_PER_STEP,
  MOVE_MS_PER_STEP_REDUCED,
  PAWN_COLORS,
  type MajorityRoundView,
  type MiniGameOutcome,
  type OngoingForfeit,
  type PawnColorId,
  type Phase,
  type PlayerState,
  type RoomEventPayload,
  type RoomSnapshot,
} from "../shared/game-events";
import type { Tier } from "../shared/renderer-contract";
import { Rng, randomId, randomSeed } from "./rng";

export interface Scheduler {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as NodeJS.Timeout),
};

/** The host is a player (on their phone) with extra powers. playerId is optional for tooling and tests. */
export type Actor = { role: "host"; playerId?: string } | { role: "player"; playerId: string };
export type Result<T = unknown> = { ok: true; data?: T; duplicate?: boolean } | { ok: false; error: string };

interface PlayerInternal extends PlayerState {
  token: string;
  disconnectedAt: number | null;
}

interface MajorityInternal {
  prompts: Array<{ question: string; a: string; b: string }>;
  round: number;
  needed: number;
  voteMs: number;
  votes: Map<string, "a" | "b">;
  guess: "a" | "b" | null;
  matches: number;
  deadline: number;
  reveal: MajorityRoundView["reveal"];
}

/** Timings in ms. Server-driven so a missing renderer completion never blocks play. */
export const TIMING = {
  starting: 2500,
  turnIntro: 1800,
  rolling: 1900,
  rollingReduced: 700,
  moveBase: 500,
  movePerStep: MOVE_MS_PER_STEP,
  movePerStepReduced: MOVE_MS_PER_STEP_REDUCED,
  result: 2600,
  forfeitDraw: 1400,
  turnEnd: 900,
  majorityReveal: 2600,
  miniGameGraceMs: 20_000,
};

const OK: Result = { ok: true };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export class Room {
  readonly code: string;
  /** Token held by the big-screen page so it can reclaim the room after a refresh. */
  readonly screenToken = randomId(16);
  readonly createdAt: number;
  readonly rng: Rng;
  private players = new Map<string, PlayerInternal>();
  private phase: Phase = "LOBBY";
  private revision = 0;
  private paused = false;
  private pauseRequestedBy: string | null = null;
  private settings: RoomSnapshot["settings"] = {
    contentMode: "MIXED",
    boardLength: 24,
    reducedMotion: false,
    highContrast: false,
    muted: false,
  };
  private turnOrder: string[] = [];
  private turnNumber = 0;
  private activePlayerId: string | null = null;
  private diceResult: number | null = null;
  private lastMove: RoomSnapshot["lastMove"] = null;
  private landingTier: Tier | null = null;
  private activeMiniGame: RoomSnapshot["activeMiniGame"] = null;
  private miniGameProgress: string | null = null;
  private majority: MajorityInternal | null = null;
  private miniGameResult: MiniGameOutcome | null = null;
  private activeForfeitId: string | null = null;
  private forfeitDeclined: string[] = [];
  private ongoing: OngoingForfeit[] = [];
  private winnerId: string | null = null;
  private pendingWinnerId: string | null = null;
  private continueForFun = false;
  private notice: string | null = null;
  private recentGames: string[] = [];
  private decks: Record<Tier, string[]> = { GREEN: [], RED: [] };
  private debugTierOverride: Tier | null = null;
  private hostPlayerId: string | null = null;
  private hostHandoffTimer: unknown = null;
  private screen: RoomSnapshot["screen"] = { connected: false, renderer: "unknown", detail: "" };

  private timer: { handle: unknown; deadline: number; fn: () => void } | null = null;
  private pausedRemaining: { ms: number; fn: () => void } | null = null;
  private seenIntents: string[] = [];
  private seenIntentSet = new Set<string>();
  readonly log: RoomEventPayload[] = [];
  lastActivity: number;

  constructor(
    code: string,
    private readonly content: ContentBundle,
    private readonly onChange: (room: Room) => void,
    private readonly sched: Scheduler = realScheduler,
    seed: number = randomSeed(),
    readonly minPlayers = 3
  ) {
    this.code = code;
    this.rng = new Rng(seed);
    this.createdAt = sched.now();
    this.lastActivity = this.createdAt;
    this.record("ROOM_CREATED", { seed, buildVersion: BUILD_VERSION });
  }

  // ---------------------------------------------------------------- helpers

  private record(type: string, data?: Record<string, unknown>) {
    this.log.push({ type, at: this.sched.now(), data });
    if (this.log.length > 3000) this.log.splice(0, this.log.length - 3000);
  }

  private changed() {
    this.revision++;
    this.lastActivity = this.sched.now();
    this.onChange(this);
  }

  private setPhase(phase: Phase) {
    this.record("PHASE", { from: this.phase, to: phase, revision: this.revision + 1 });
    this.phase = phase;
  }

  private schedule(ms: number, fn: () => void) {
    this.clearTimer();
    const wrapped = () => {
      this.timer = null;
      fn();
    };
    if (this.paused) {
      this.pausedRemaining = { ms, fn: wrapped };
      return;
    }
    this.timer = { handle: this.sched.set(wrapped, ms), deadline: this.sched.now() + ms, fn: wrapped };
  }

  private clearTimer() {
    if (this.timer) this.sched.clear(this.timer.handle);
    this.timer = null;
    this.pausedRemaining = null;
  }

  private seen(intentId: string | undefined): boolean {
    if (!intentId) return false;
    if (this.seenIntentSet.has(intentId)) return true;
    this.seenIntentSet.add(intentId);
    this.seenIntents.push(intentId);
    if (this.seenIntents.length > 1000) this.seenIntentSet.delete(this.seenIntents.shift()!);
    return false;
  }

  private connectedPlayers() {
    return [...this.players.values()].filter((p) => p.connected);
  }

  private get forfeitsById(): Map<string, ForfeitDefinition> {
    return new Map(this.content.forfeits.map((f) => [f.id, f]));
  }

  private miniGameDef(id: string): MiniGameDefinition | undefined {
    return this.content.minigames.find((g) => g.id === id);
  }

  getPlayer(id: string) {
    return this.players.get(id);
  }

  getPhase() {
    return this.phase;
  }

  // ---------------------------------------------------------------- snapshot

  snapshot(): RoomSnapshot {
    const m = this.majority;
    let majority: MajorityRoundView | null = null;
    if (m && this.activeMiniGame?.id === "majority_mind" && this.phase === "MINIGAME_ACTIVE") {
      const prompt = m.prompts[m.round];
      majority = {
        round: m.round,
        totalRounds: m.prompts.length,
        question: prompt.question,
        a: prompt.a,
        b: prompt.b,
        deadline: m.deadline,
        votesIn: m.votes.size,
        votersExpected: this.majorityVoters().length,
        activeGuessed: m.guess !== null,
        reveal: m.reveal,
        matches: m.matches,
        needed: m.needed,
      };
    }
    return {
      schemaVersion: 1,
      buildVersion: BUILD_VERSION,
      revision: this.revision,
      roomCode: this.code,
      phase: this.phase,
      paused: this.paused,
      pauseRequestedBy: this.pauseRequestedBy,
      serverNow: this.sched.now(),
      settings: { ...this.settings },
      board: this.boardTiers(),
      players: [...this.players.values()].map(({ token, disconnectedAt, ...p }) => ({ ...p })),
      turnOrder: [...this.turnOrder],
      turnNumber: this.turnNumber,
      activePlayerId: this.activePlayerId,
      diceResult: this.diceResult,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      landingTier: this.landingTier,
      activeMiniGame: this.activeMiniGame ? { ...this.activeMiniGame } : null,
      miniGameProgress: this.miniGameProgress,
      majority,
      miniGameResult: this.miniGameResult,
      activeForfeitId: this.activeForfeitId,
      forfeitDeclined: [...this.forfeitDeclined],
      ongoingForfeits: this.ongoing.map((o) => ({ ...o })),
      winnerId: this.winnerId,
      pendingWinnerId: this.pendingWinnerId,
      continueForFun: this.continueForFun,
      minPlayers: this.minPlayers,
      phaseEndsAt: this.timer ? this.timer.deadline : null,
      notice: this.notice,
      hostPlayerId: this.hostPlayerId,
      screen: { ...this.screen },
    };
  }

  isHost(playerId: string | undefined | null): boolean {
    return !!playerId && playerId === this.hostPlayerId;
  }

  setScreenStatus(next: Partial<RoomSnapshot["screen"]>) {
    const merged = { ...this.screen, ...next };
    if (JSON.stringify(merged) === JSON.stringify(this.screen)) return;
    this.screen = merged;
    this.record("SCREEN_STATUS", { ...merged });
    this.changed();
  }

  /** Board tiers as played, after applying Green-only mode. */
  boardTiers(): RoomSnapshot["board"] {
    return this.content.board.tiles.map((t) =>
      t === "RED" && this.settings.contentMode === "GREEN_ONLY" ? "GREEN" : t
    );
  }

  private tierForTile(tile: number): Tier {
    if (this.debugTierOverride) {
      const t = this.debugTierOverride;
      this.debugTierOverride = null;
      return this.settings.contentMode === "GREEN_ONLY" ? "GREEN" : t;
    }
    const t = this.boardTiers()[tile];
    if (t === "RED") return "RED";
    if (t === "FINISH") return this.settings.contentMode === "MIXED" ? "RED" : "GREEN";
    return "GREEN";
  }

  // ---------------------------------------------------------------- lobby

  takenColors(): PawnColorId[] {
    return [...this.players.values()].map((p) => p.color);
  }

  join(nameRaw: string, color: PawnColorId): Result<{ playerId: string; token: string; name: string }> {
    if (this.phase !== "LOBBY") return fail("The game has already started. Ask the host to add you after this game.");
    if (this.players.size >= MAX_PLAYERS) return fail("This room is full (8 players).");
    let name = (nameRaw ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
    if (!name) return fail("Enter a name between 1 and 16 characters.");
    if (!PAWN_COLORS.some((c) => c.id === color)) return fail("Pick a pawn colour.");
    if (this.takenColors().includes(color)) return fail("That colour was just taken. Pick another.");
    const names = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (names.has(name.toLowerCase())) {
      let n = 2;
      const base = name.slice(0, 14);
      while (names.has(`${base} ${n}`.toLowerCase())) n++;
      name = `${base} ${n}`;
    }
    const id = "p_" + randomId(8);
    const token = randomId(24);
    this.players.set(id, {
      id,
      name,
      color,
      tileIndex: 0,
      connected: true,
      ready: false,
      finished: false,
      token,
      disconnectedAt: null,
    });
    if (!this.hostPlayerId) this.hostPlayerId = id;
    this.record("PLAYER_JOINED", { playerId: id, host: this.hostPlayerId === id });
    this.changed();
    return { ok: true, data: { playerId: id, token, name } };
  }

  rejoin(playerId: string, token: string): Result<{ playerId: string; name: string }> {
    const p = this.players.get(playerId);
    if (!p || p.token !== token) return fail("Could not restore your player. Rejoin as new.");
    p.connected = true;
    p.disconnectedAt = null;
    this.record("PLAYER_RECONNECTED", { playerId });
    if (this.notice?.startsWith(`${p.name} disconnected`)) this.notice = `${p.name} is back.`;
    // A refreshed phone has lost its local mini-game, so restart it rather than leave the turn stuck.
    if (playerId === this.activePlayerId && this.phase === "MINIGAME_ACTIVE" && this.activeMiniGame?.id !== "majority_mind") {
      this.retryMiniGame(`${p.name} reconnected. Mini-game restarts.`);
      return { ok: true, data: { playerId, name: p.name } };
    }
    this.changed();
    return { ok: true, data: { playerId, name: p.name } };
  }

  disconnect(playerId: string) {
    const p = this.players.get(playerId);
    if (!p || !p.connected) return;
    p.connected = false;
    p.disconnectedAt = this.sched.now();
    this.record("PLAYER_DISCONNECTED", { playerId });
    if (playerId === this.hostPlayerId) {
      if (this.hostHandoffTimer) this.sched.clear(this.hostHandoffTimer);
      this.hostHandoffTimer = this.sched.set(() => {
        this.hostHandoffTimer = null;
        const host = this.players.get(this.hostPlayerId ?? "");
        if (host && host.connected) return;
        const next = this.connectedPlayers()[0];
        if (!next) return;
        this.hostPlayerId = next.id;
        this.notice = `${next.name} is now the host.`;
        this.record("HOST_HANDOFF", { to: next.id, reason: "host disconnected" });
        this.changed();
      }, RECONNECT_GRACE_MS);
    }
    if (playerId === this.activePlayerId && this.phase !== "LOBBY" && this.phase !== "GAME_OVER")
      this.notice = `${p.name} disconnected. Waiting up to 30 seconds. Host can Skip Turn.`;
    if (this.majority && this.phase === "MINIGAME_ACTIVE") this.checkMajorityRoundComplete();
    this.changed();
  }

  // ---------------------------------------------------------------- intents

  handle(type: string, payload: Record<string, any>, actor: Actor): Result {
    if (this.seen(payload?.intentId)) return { ok: true, duplicate: true };
    const isHost = actor.role === "host";
    const pid = actor.playerId ?? null;
    const isActive = pid !== null && pid === this.activePlayerId;
    const gameplayBlocked = this.paused;

    const hostOnly = () => (isHost ? null : fail("Only the host can do that."));
    const activeOnly = () => (isActive ? null : fail("It is not your turn."));
    const notPaused = () => (gameplayBlocked ? fail("The game is paused.") : null);
    const inPhase = (...ps: Phase[]) => (ps.includes(this.phase) ? null : fail(`Not allowed during ${this.phase}.`));
    const guard = (...checks: Array<Result | null>) => checks.find((c) => c !== null) ?? null;

    this.record("INTENT", { type, actor: isHost ? "host" : pid, intentId: payload?.intentId });

    switch (type) {
      case "player:ready": {
        const g = guard(inPhase("LOBBY"));
        if (g) return g;
        const p = pid ? this.players.get(pid) : null;
        if (!p) return fail("Unknown player.");
        p.ready = !!payload.ready;
        this.changed();
        return OK;
      }
      case "player:request-pause": {
        if (!pid) return fail("Unknown player.");
        this.pauseRequestedBy = pid;
        this.record("PAUSE_REQUESTED", { playerId: pid });
        this.changed();
        return OK;
      }
      case "host:settings": {
        const g = guard(hostOnly());
        if (g) return g;
        if (payload.contentMode === "GREEN_ONLY" || payload.contentMode === "MIXED") {
          if (this.phase !== "LOBBY" && this.phase !== "GAME_OVER")
            return fail("Content mode can only change in the lobby.");
          this.settings.contentMode = payload.contentMode;
        }
        for (const k of ["reducedMotion", "highContrast", "muted"] as const)
          if (typeof payload[k] === "boolean") this.settings[k] = payload[k];
        this.record("SETTINGS", { ...this.settings });
        this.changed();
        return OK;
      }
      case "host:kick": {
        const g = guard(hostOnly());
        if (g) return g;
        const target = this.players.get(payload.targetId);
        if (!target) return fail("Unknown player.");
        if (target.id === pid) return fail("Hand host to someone else before leaving.");
        this.players.delete(target.id);
        this.turnOrder = this.turnOrder.filter((id) => id !== target.id);
        this.record("PLAYER_REMOVED", { playerId: target.id });
        if (this.activePlayerId === target.id && this.phase !== "GAME_OVER") {
          this.activePlayerId = null;
          this.nextTurn(target.id);
        } else this.changed();
        return OK;
      }
      case "host:transfer": {
        const g = guard(hostOnly());
        if (g) return g;
        const target = this.players.get(payload.targetId);
        if (!target) return fail("Unknown player.");
        this.hostPlayerId = target.id;
        this.notice = `${target.name} is now the host.`;
        this.record("HOST_HANDOFF", { to: target.id, reason: "transfer" });
        this.changed();
        return OK;
      }
      case "game:start": {
        const g = guard(hostOnly(), inPhase("LOBBY"));
        if (g) return g;
        return this.startGame();
      }
      case "turn:roll": {
        const g = guard(activeOnly(), inPhase("WAITING_FOR_ROLL"), notPaused());
        if (g) return g;
        return this.roll("player");
      }
      case "host:roll-for-player": {
        const g = guard(hostOnly(), inPhase("WAITING_FOR_ROLL"), notPaused());
        if (g) return g;
        return this.roll("host");
      }
      case "minigame:start": {
        const g = guard(activeOnly(), inPhase("MINIGAME_BRIEF"), notPaused());
        if (g) return g;
        return this.startMiniGame();
      }
      case "minigame:input": {
        if (this.phase !== "MINIGAME_ACTIVE" || gameplayBlocked) return fail("No mini-game running.");
        if (payload.vote === "a" || payload.vote === "b") return this.majorityVote(pid, payload.vote);
        if (!isActive) return fail("It is not your turn.");
        if (typeof payload.progress === "string") {
          this.miniGameProgress = payload.progress.slice(0, 60);
          this.changed();
        }
        return OK;
      }
      case "minigame:result": {
        const g = guard(activeOnly(), inPhase("MINIGAME_ACTIVE"), notPaused());
        if (g) return g;
        if (this.activeMiniGame?.id === "majority_mind") return fail("Majority Mind is scored by the server.");
        if (!["SUCCESS", "FAILURE", "VOID"].includes(payload.outcome)) return fail("Invalid result. Resync.");
        if (payload.attempt !== undefined && payload.attempt !== this.activeMiniGame?.attempt)
          return fail("Stale mini-game result. Resync.");
        this.record("MINIGAME_CLIENT_RESULT", { outcome: payload.outcome, detail: payload.detail });
        this.resolveMiniGame(payload.outcome);
        return OK;
      }
      case "forfeit:accept": {
        const g = guard(activeOnly(), inPhase("FORFEIT_DECISION"), notPaused());
        if (g) return g;
        return this.forfeitDecision(!!payload.accept);
      }
      case "host:complete-forfeit": {
        const g = guard(hostOnly(), inPhase("FORFEIT_DECISION", "FORFEIT_ACTIVE"));
        if (g) return g;
        if (this.phase === "FORFEIT_DECISION") {
          // Host moving on before the player accepted counts as skip, never as consent.
          this.record("FORFEIT_SKIPPED_BY_HOST", { forfeitId: this.activeForfeitId });
        } else this.record("FORFEIT_COMPLETED", { forfeitId: this.activeForfeitId });
        this.endTurn();
        return OK;
      }
      case "host:skip-content": {
        const g = guard(hostOnly());
        if (g) return g;
        this.record("HOST_SKIP", { phase: this.phase, miniGame: this.activeMiniGame?.id, forfeit: this.activeForfeitId });
        if (this.phase === "MINIGAME_BRIEF" || this.phase === "MINIGAME_ACTIVE") {
          this.resolveMiniGame("VOID");
          return OK;
        }
        if (this.phase === "FORFEIT_DECISION" || this.phase === "FORFEIT_ACTIVE" || this.phase === "FORFEIT_DRAW") {
          this.endTurn();
          return OK;
        }
        return fail("Nothing to skip right now.");
      }
      case "host:retry-minigame": {
        const g = guard(hostOnly(), inPhase("MINIGAME_BRIEF", "MINIGAME_ACTIVE"));
        if (g) return g;
        this.retryMiniGame("Host restarted the mini-game.");
        return OK;
      }
      case "host:skip-turn": {
        const g = guard(hostOnly());
        if (g) return g;
        if (this.phase === "LOBBY" || this.phase === "GAME_OVER") return fail("No turn to skip.");
        this.record("TURN_SKIPPED", { playerId: this.activePlayerId });
        this.endTurn();
        return OK;
      }
      case "host:pause": {
        const g = guard(hostOnly());
        if (g) return g;
        this.pause();
        return OK;
      }
      case "host:resume": {
        const g = guard(hostOnly());
        if (g) return g;
        this.resume();
        return OK;
      }
      case "host:play-again":
      case "host:end-game": {
        const g = guard(hostOnly());
        if (g) return g;
        this.resetToLobby();
        return OK;
      }
      case "host:continue-for-fun": {
        const g = guard(hostOnly(), inPhase("GAME_OVER"));
        if (g) return g;
        if (!this.winnerId) return fail("No winner yet.");
        this.continueForFun = true;
        const w = this.players.get(this.winnerId);
        if (w) w.finished = true;
        this.record("CONTINUE_FOR_FUN");
        this.nextTurn(this.activePlayerId);
        return OK;
      }
      case "host:debug": {
        const g = guard(hostOnly());
        if (g) return g;
        return this.debug(payload.action);
      }
      default:
        return fail(`Unknown intent ${type}`);
    }
  }

  // ---------------------------------------------------------------- flow

  private startGame(): Result {
    const ready = [...this.players.values()].filter((p) => p.ready);
    if (ready.length < this.minPlayers) return fail(`Need at least ${this.minPlayers} Ready players.`);
    // Players who never marked Ready sit this game out.
    for (const p of [...this.players.values()]) if (!p.ready) this.players.delete(p.id);
    this.turnOrder = this.rng.shuffle([...this.players.keys()]);
    for (const p of this.players.values()) {
      p.tileIndex = 0;
      p.finished = false;
    }
    this.decks = { GREEN: this.freshDeck("GREEN"), RED: this.freshDeck("RED") };
    this.recentGames = [];
    this.winnerId = null;
    this.pendingWinnerId = null;
    this.continueForFun = false;
    this.turnNumber = 0;
    this.ongoing = [];
    this.record("GAME_STARTED", { turnOrder: this.turnOrder, contentMode: this.settings.contentMode });
    this.setPhase("STARTING");
    this.schedule(TIMING.starting, () => this.beginTurn(this.turnOrder[0]));
    this.changed();
    return OK;
  }

  private beginTurn(playerId: string) {
    this.activePlayerId = playerId;
    this.turnNumber++;
    this.diceResult = null;
    this.landingTier = null;
    this.activeMiniGame = null;
    this.miniGameProgress = null;
    this.majority = null;
    this.miniGameResult = null;
    this.activeForfeitId = null;
    this.forfeitDeclined = [];
    this.notice = null;
    // Ongoing forfeits end automatically at the start of the player's next turn.
    const ended = this.ongoing.filter((o) => o.playerId === playerId);
    if (ended.length) {
      this.ongoing = this.ongoing.filter((o) => o.playerId !== playerId);
      this.notice = `${this.players.get(playerId)?.name} is free from ${ended.map((e) => e.name).join(", ")}.`;
    }
    this.record("TURN_BEGIN", { playerId, turnNumber: this.turnNumber });
    this.setPhase("TURN_INTRO");
    this.schedule(TIMING.turnIntro, () => {
      this.setPhase("WAITING_FOR_ROLL");
      this.changed();
    });
    this.changed();
  }

  private roll(by: "player" | "host"): Result {
    const result = this.rng.int(1, 6);
    this.diceResult = result;
    this.record("DICE", { playerId: this.activePlayerId, result, by });
    this.setPhase("ROLLING");
    this.schedule(this.settings.reducedMotion ? TIMING.rollingReduced : TIMING.rolling, () => this.move());
    this.changed();
    return { ok: true, data: { result } };
  }

  moveDurationMs(steps: number) {
    return steps * (this.settings.reducedMotion ? TIMING.movePerStepReduced : TIMING.movePerStep);
  }

  private move() {
    const p = this.players.get(this.activePlayerId ?? "");
    if (!p || this.diceResult === null) return this.endTurn();
    const from = p.tileIndex;
    const to = Math.min(from + this.diceResult, FINISH_TILE);
    p.tileIndex = to;
    this.lastMove = { turnNumber: this.turnNumber, playerId: p.id, from, to };
    this.landingTier = this.tierForTile(to);
    if (to === FINISH_TILE && !this.winnerId && !this.pendingWinnerId) this.pendingWinnerId = p.id;
    this.record("MOVE", { playerId: p.id, from, to, landingTier: this.landingTier });
    this.setPhase("MOVING");
    this.schedule(TIMING.moveBase + this.moveDurationMs(to - from), () => this.selectMiniGame());
    this.changed();
  }

  /** Exposed for tests. */
  eligibleMiniGames(): MiniGameDefinition[] {
    const connected = this.connectedPlayers().length;
    return this.content.minigames.filter((g) => g.enabled && g.minPlayers <= connected);
  }

  private selectMiniGame() {
    const eligible = this.eligibleMiniGames();
    const recent = this.recentGames.slice(-6);
    let pool = eligible.filter((g) => !recent.includes(g.id));
    if (!pool.length) pool = eligible;
    const game = this.rng.pick(pool);
    this.recentGames.push(game.id);
    this.activeMiniGame = { id: game.id, difficulty: this.landingTier ?? "GREEN", attempt: 1, startedAt: null };
    this.miniGameProgress = null;
    this.record("MINIGAME_SELECTED", { id: game.id, difficulty: this.activeMiniGame.difficulty });
    this.setPhase("MINIGAME_BRIEF");
    this.changed();
  }

  private startMiniGame(): Result {
    if (!this.activeMiniGame) return fail("No mini-game selected.");
    const def = this.miniGameDef(this.activeMiniGame.id);
    if (!def) return fail("Unknown mini-game.");
    this.activeMiniGame.startedAt = this.sched.now();
    this.miniGameProgress = null;
    this.notice = null;
    this.setPhase("MINIGAME_ACTIVE");
    this.record("MINIGAME_STARTED", { id: def.id, attempt: this.activeMiniGame.attempt });
    if (def.id === "majority_mind") this.startMajority(def);
    else
      this.schedule(def.maxDurationMs + 3000 + TIMING.miniGameGraceMs, () => {
        this.notice = "No result from the phone. Host: Retry or Skip.";
        this.record("MINIGAME_NO_RESULT");
        this.changed();
      });
    this.changed();
    return OK;
  }

  private retryMiniGame(notice: string) {
    if (!this.activeMiniGame) return;
    this.clearTimer();
    this.majority = null;
    this.miniGameProgress = null;
    this.activeMiniGame = { ...this.activeMiniGame, attempt: this.activeMiniGame.attempt + 1, startedAt: null };
    this.notice = notice;
    this.record("MINIGAME_RETRY", { attempt: this.activeMiniGame.attempt });
    this.setPhase("MINIGAME_BRIEF");
    this.changed();
  }

  private resolveMiniGame(outcome: MiniGameOutcome) {
    this.clearTimer();
    this.majority = null;
    this.miniGameResult = outcome;
    this.notice = outcome === "VOID" ? "Mini-game skipped. No forfeit." : null;
    this.record("MINIGAME_RESULT", { id: this.activeMiniGame?.id, outcome });
    this.setPhase("MINIGAME_RESULT");
    this.schedule(TIMING.result, () => {
      if (outcome === "FAILURE") this.drawForfeit();
      else this.endTurn();
    });
    this.changed();
  }

  // ---------------------------------------------------------------- majority mind

  private majorityVoters() {
    return this.connectedPlayers().filter((p) => p.id !== this.activePlayerId);
  }

  private startMajority(def: MiniGameDefinition) {
    const cfg = this.activeMiniGame!.difficulty === "RED" ? def.redConfig : def.greenConfig;
    const rounds = Number(cfg.rounds ?? 1);
    this.majority = {
      prompts: this.rng.shuffle(this.content.majorityPrompts).slice(0, rounds),
      round: 0,
      needed: Number(cfg.needed ?? 1),
      voteMs: Number(cfg.voteSeconds ?? 8) * 1000,
      votes: new Map(),
      guess: null,
      matches: 0,
      deadline: 0,
      reveal: null,
    };
    this.startMajorityRound();
  }

  private startMajorityRound() {
    const m = this.majority!;
    m.votes = new Map();
    m.guess = null;
    m.reveal = null;
    m.deadline = this.sched.now() + m.voteMs;
    this.schedule(m.voteMs, () => this.revealMajorityRound());
  }

  private majorityVote(pid: string | null, vote: "a" | "b"): Result {
    const m = this.majority;
    if (!m || m.reveal || !pid) return fail("Voting is closed.");
    if (pid === this.activePlayerId) m.guess = vote;
    else m.votes.set(pid, vote);
    this.checkMajorityRoundComplete();
    this.changed();
    return OK;
  }

  private checkMajorityRoundComplete() {
    const m = this.majority;
    if (!m || m.reveal) return;
    const voters = this.majorityVoters();
    if (m.guess !== null && voters.every((v) => m.votes.has(v.id))) this.revealMajorityRound();
  }

  private revealMajorityRound() {
    const m = this.majority;
    if (!m) return;
    let a = 0;
    let b = 0;
    for (const v of m.votes.values()) v === "a" ? a++ : b++;
    // Tie (including no votes) favours the active player, as long as they guessed.
    const majority: "a" | "b" = a === b ? (m.guess ?? "a") : a > b ? "a" : "b";
    const matched = m.guess !== null && (a === b || m.guess === majority);
    if (matched) m.matches++;
    m.reveal = { majority, aVotes: a, bVotes: b, guess: m.guess, matched };
    this.record("MAJORITY_ROUND", { round: m.round, a, b, guess: m.guess, matched });
    const roundsLeft = m.prompts.length - m.round - 1;
    this.schedule(TIMING.majorityReveal, () => {
      if (m.matches >= m.needed) return this.resolveMiniGame("SUCCESS");
      if (m.matches + roundsLeft < m.needed) return this.resolveMiniGame("FAILURE");
      m.round++;
      this.startMajorityRound();
      this.changed();
    });
    this.changed();
  }

  // ---------------------------------------------------------------- forfeits

  private freshDeck(tier: Tier): string[] {
    return this.rng.shuffle(this.content.forfeits.filter((f) => f.tier === tier && f.enabledByDefault).map((f) => f.id));
  }

  private drawCard(tier: Tier, excludeConsent: boolean): string | null {
    const byId = this.forfeitsById;
    const blocked = (id: string) =>
      this.forfeitDeclined.includes(id) || (excludeConsent && byId.get(id)!.tags.includes("PHYSICAL_CONTACT"));
    if (!this.decks[tier].some((id) => !blocked(id))) {
      this.decks[tier] = this.freshDeck(tier);
      this.record("DECK_RESHUFFLED", { tier });
    }
    const idx = this.decks[tier].findIndex((id) => !blocked(id));
    if (idx === -1) return null;
    return this.decks[tier].splice(idx, 1)[0];
  }

  private drawForfeit() {
    const tier: Tier = this.settings.contentMode === "GREEN_ONLY" ? "GREEN" : (this.activeMiniGame?.difficulty ?? "GREEN");
    const id = this.drawCard(tier, false);
    this.activeForfeitId = id;
    this.record("FORFEIT_DRAWN", { tier, forfeitId: id });
    this.setPhase("FORFEIT_DRAW");
    this.schedule(TIMING.forfeitDraw, () => {
      this.setPhase("FORFEIT_DECISION");
      this.changed();
    });
    this.changed();
  }

  private forfeitDecision(accept: boolean): Result {
    const card = this.forfeitsById.get(this.activeForfeitId ?? "");
    if (!card) return fail("No forfeit card.");
    if (accept) {
      this.record("FORFEIT_ACCEPTED", { forfeitId: card.id });
      if (card.tags.includes("ONGOING") && this.activePlayerId)
        this.ongoing.push({ playerId: this.activePlayerId, forfeitId: card.id, name: card.name });
      this.setPhase("FORFEIT_ACTIVE");
      this.changed();
      return OK;
    }
    if (!card.tags.includes("PHYSICAL_CONTACT")) return fail("This card cannot be declined. Ask the host to skip it.");
    // Declining a consent card is always allowed and never penalised. Draw a non-contact replacement.
    this.forfeitDeclined.push(card.id);
    this.decks[card.tier].push(card.id);
    const replacement = this.drawCard(card.tier, true);
    this.record("FORFEIT_DECLINED", { forfeitId: card.id, replacement });
    this.activeForfeitId = replacement;
    this.notice = `${this.players.get(this.activePlayerId ?? "")?.name ?? "Player"} said no thanks. New card drawn.`;
    if (!replacement) {
      this.endTurn();
      return OK;
    }
    this.changed();
    return OK;
  }

  // ---------------------------------------------------------------- turn end / win

  private endTurn() {
    this.clearTimer();
    this.majority = null;
    this.setPhase("TURN_END");
    this.schedule(TIMING.turnEnd, () => this.afterTurnEnd());
    this.changed();
  }

  private afterTurnEnd() {
    const p = this.players.get(this.activePlayerId ?? "");
    if (p && p.tileIndex >= FINISH_TILE && !p.finished) {
      p.finished = true;
      if (!this.winnerId) {
        this.winnerId = p.id;
        this.pendingWinnerId = null;
        this.record("WINNER", { playerId: p.id });
        this.setPhase("GAME_OVER");
        this.changed();
        return;
      }
    }
    if (this.continueForFun) {
      const left = [...this.players.values()].filter((x) => !x.finished);
      if (left.length <= 1) {
        this.record("FUN_ROUND_COMPLETE");
        this.setPhase("GAME_OVER");
        this.changed();
        return;
      }
    }
    this.nextTurn(this.activePlayerId);
  }

  private nextTurn(fromId: string | null) {
    const order = this.turnOrder;
    if (!order.length) return this.resetToLobby();
    const start = fromId ? order.indexOf(fromId) : -1;
    for (let i = 1; i <= order.length; i++) {
      const id = order[(start + i + order.length) % order.length];
      const p = this.players.get(id);
      if (p && p.connected && !p.finished) return this.beginTurn(id);
    }
    // Nobody connected: hand it to the next unfinished player anyway; host can skip.
    for (let i = 1; i <= order.length; i++) {
      const id = order[(start + i + order.length) % order.length];
      const p = this.players.get(id);
      if (p && !p.finished) return this.beginTurn(id);
    }
    this.setPhase("GAME_OVER");
    this.changed();
  }

  // ---------------------------------------------------------------- pause

  private pause() {
    if (this.paused) return;
    this.paused = true;
    this.pauseRequestedBy = null;
    this.record("PAUSED", { phase: this.phase });
    if (this.phase === "MINIGAME_ACTIVE") {
      // A running phone mini-game cannot be frozen fairly. Restart it after resume.
      this.retryMiniGame("Paused mid-game. The mini-game will restart.");
    } else if (this.timer) {
      const remaining = Math.max(0, this.timer.deadline - this.sched.now());
      const fn = this.timer.fn;
      this.sched.clear(this.timer.handle);
      this.timer = null;
      this.pausedRemaining = { ms: remaining, fn };
    }
    this.changed();
  }

  private resume() {
    if (!this.paused) return;
    this.paused = false;
    this.record("RESUMED", { phase: this.phase });
    const pending = this.pausedRemaining;
    this.pausedRemaining = null;
    if (pending) this.timer = { handle: this.sched.set(pending.fn, pending.ms), deadline: this.sched.now() + pending.ms, fn: pending.fn };
    this.changed();
  }

  // ---------------------------------------------------------------- reset / debug

  private resetToLobby() {
    this.clearTimer();
    this.paused = false;
    this.pauseRequestedBy = null;
    for (const p of this.players.values()) {
      p.tileIndex = 0;
      p.ready = false;
      p.finished = false;
    }
    this.turnOrder = [];
    this.turnNumber = 0;
    this.activePlayerId = null;
    this.diceResult = null;
    this.lastMove = null;
    this.landingTier = null;
    this.activeMiniGame = null;
    this.miniGameProgress = null;
    this.majority = null;
    this.miniGameResult = null;
    this.activeForfeitId = null;
    this.forfeitDeclined = [];
    this.ongoing = [];
    this.winnerId = null;
    this.pendingWinnerId = null;
    this.continueForFun = false;
    this.notice = null;
    this.record("RESET_TO_LOBBY");
    this.setPhase("LOBBY");
    this.changed();
  }

  private debug(action: string): Result {
    this.record("DEBUG", { action });
    switch (action) {
      case "FORCE_SUCCESS":
      case "FORCE_FAILURE":
        if (this.phase !== "MINIGAME_BRIEF" && this.phase !== "MINIGAME_ACTIVE") return fail("No mini-game to force.");
        this.resolveMiniGame(action === "FORCE_SUCCESS" ? "SUCCESS" : "FAILURE");
        return OK;
      case "JUMP_NEAR_FINISH":
        for (const p of this.players.values()) p.tileIndex = Math.max(p.tileIndex, 18);
        this.changed();
        return OK;
      case "FORCE_TIER_RED":
      case "FORCE_TIER_GREEN":
        this.debugTierOverride = action === "FORCE_TIER_RED" ? "RED" : "GREEN";
        this.notice = `Debug: next landing will be ${this.debugTierOverride}.`;
        this.changed();
        return OK;
      default:
        return fail("Unknown debug action.");
    }
  }

  /** Releases timers. Called when the room is garbage-collected. */
  destroy() {
    this.clearTimer();
    if (this.hostHandoffTimer) this.sched.clear(this.hostHandoffTimer);
  }
}
