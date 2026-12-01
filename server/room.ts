import { restoreBoard } from "../shared/board";
import { FORFEITS, type ForfeitAction } from "../shared/forfeit-content";
import {
  BUILD_VERSION, MOVE_MS_PER_STEP, MOVE_MS_PER_STEP_REDUCED, PAWN_COLORS, STEP_DELTA,
  type AckResponse, type HostCommand, type HostSnapshot, type IntentMeta, type Movement,
  type Outcome, type Phase, type RoomSnapshot, type Settings, type Team, type TimerView,
} from "../shared/game-events";
import type { Tier, WorldBoard } from "../shared/renderer-contract";
import {
  newChallengeHistory, drawChallenge, challengePublic, challengePrivate, applyChallengeAction,
} from "./challenges";
import { createForfeits, beginForfeit, actForfeit, expireForfeits, getForfeitView } from "./forfeits";
import { randomId, randomSeed, Rng } from "./rng";

export interface Scheduler {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

interface GameState {
  phase: Phase;
  settings: Settings;
  teams: Team[];
  turnOrder: string[];
  activeTeamId: string | null;
  turnNumber: number;
  paused: boolean;
  timer: TimerView;
  resumeTimer: boolean;
  phaseEndsAt: number | null;
  pausedPhaseMs: number | null;
  diceResult: number | null;
  diceOrigin: number | null;
  landingIndex: number | null;
  landingTier: Tier | null;
  lastMove: Movement | null;
  challenge: ReturnType<typeof drawChallenge> | null;
  challengeHistory: ReturnType<typeof newChallengeHistory>;
  outcome: Outcome | null;
  disabledCardIds: string[];
  deck: ReturnType<typeof createForfeits>;
  winnerId: string | null;
}

interface Checkpoint { state: GameState; rngCursor: number; at: number }
export interface RoomSave {
  schemaVersion: 2;
  code: string;
  revision: number;
  game: GameState;
  board: WorldBoard;
  rngCursor: number;
  intentReceipts: [string, string][];
  checkpoints: Checkpoint[];
  log: { revision: number; at: number; action: string }[];
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const idleTimer = (durationMs = 0): TimerView => ({
  status: "IDLE", durationMs, remainingMs: durationMs, endsAt: null,
});

function setupState(): GameState {
  return {
    phase: "LOBBY", settings: { reducedMotion: false, highContrast: false, muted: false },
    teams: [], turnOrder: [], activeTeamId: null, turnNumber: 0, paused: false,
    timer: idleTimer(), resumeTimer: false, phaseEndsAt: null, pausedPhaseMs: null,
    diceResult: null, diceOrigin: null, landingIndex: null, landingTier: null, lastMove: null,
    challenge: null, challengeHistory: newChallengeHistory(), outcome: null,
    disabledCardIds: [], deck: createForfeits(), winnerId: null,
  };
}

// A checkpoint precedes a committed game operation. Timer ticks and animation
// transitions belong to that operation and must never replace its checkpoint.
const checkpointed = new Set<HostCommand["type"]>([
  "submit-roll", "challenge-replace", "challenge-skip", "challenge-resolve",
  "forfeit-action", "next-team", "adjust-position", "end",
]);

export class Room {
  private state: GameState;
  private readonly board: WorldBoard;
  private revision: number;
  private rng: Rng;
  private readonly scheduler: Scheduler;
  private readonly listeners = new Set<() => void>();
  private readonly receipts: Map<string, string>;
  private readonly checkpoints: Checkpoint[];
  private readonly log: RoomSave["log"];
  private alarm: unknown = null;

  constructor(readonly code: string, options: { scheduler?: Scheduler; seed?: number; saved?: RoomSave } = {}) {
    this.scheduler = options.scheduler ?? realScheduler;
    const saved = options.saved;
    if (saved) check(saved.code === code && saved.schemaVersion === 2, "Incompatible room save.");
    this.board = structuredClone(restoreBoard(saved?.board));
    this.state = saved ? structuredClone(saved.game) : setupState();
    this.revision = saved?.revision ?? 0;
    this.rng = new Rng(saved?.rngCursor ?? options.seed ?? randomSeed());
    this.receipts = new Map(saved?.intentReceipts);
    this.checkpoints = structuredClone(saved?.checkpoints ?? []);
    this.log = structuredClone(saved?.log ?? []);
    this.schedule();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  dispose() {
    if (this.alarm !== null) this.scheduler.clear(this.alarm);
    this.alarm = null;
    this.listeners.clear();
  }

  serialize(): RoomSave {
    return structuredClone({
      schemaVersion: 2, code: this.code, revision: this.revision, game: this.state, board: this.board,
      rngCursor: this.rng.cursor, intentReceipts: [...this.receipts.entries()],
      checkpoints: this.checkpoints, log: this.log,
    });
  }

  private snapshot(host: boolean): RoomSnapshot {
    const s = this.state;
    const now = this.scheduler.now();
    // Explicit field projection is the network privacy boundary. Content queues,
    // answer keys, RNG state and undo history are never public snapshot fields.
    return structuredClone({
      schemaVersion: 2, buildVersion: BUILD_VERSION, roomCode: this.code, revision: this.revision,
      serverNow: now, phase: s.phase, paused: s.paused, settings: s.settings, board: this.board,
      teams: s.teams, turnOrder: s.turnOrder, activeTeamId: s.activeTeamId, turnNumber: s.turnNumber,
      round: s.turnNumber ? Math.ceil(s.turnNumber / s.turnOrder.length) : 0,
      diceResult: s.diceResult, diceOrigin: s.diceOrigin, landingIndex: s.landingIndex,
      landingTier: s.landingTier, lastMove: s.lastMove, outcome: s.outcome, winnerId: s.winnerId,
      challenge: s.challenge ? challengePublic(s.challenge) : null,
      timer: { ...s.timer, remainingMs: s.timer.endsAt === null ? s.timer.remainingMs : Math.max(0, s.timer.endsAt - now) },
      phaseEndsAt: s.phaseEndsAt,
      forfeit: ["FORFEIT_DRAW", "FORFEIT_ACTIVE", "TURN_END"].includes(s.phase) ? getForfeitView(s.deck, host) : null,
      reminders: s.deck.reminders,
    });
  }

  publicSnapshot(): RoomSnapshot { return this.snapshot(false); }

  hostSnapshot(): HostSnapshot {
    return {
      ...this.snapshot(true),
      privateChallenge: this.state.challenge ? structuredClone(challengePrivate(this.state.challenge, this.state.timer.status === "EXPIRED")) : null,
      disabledCardIds: [...this.state.disabledCardIds], canUndo: this.checkpoints.length > 0,
    };
  }

  hostCommand(actor: "host" | "tv", command: HostCommand, meta: IntentMeta): AckResponse {
    if (actor !== "host") return { ok: false, error: "Only the paired host can control this room." };
    if (!meta || typeof meta.intentId !== "string" || meta.intentId.length < 1 || meta.intentId.length > 128 ||
      !command || typeof command !== "object" || typeof command.type !== "string") {
      return { ok: false, error: "Invalid host command." };
    }
    const signature = JSON.stringify(command);
    const received = this.receipts.get(meta.intentId);
    if (received !== undefined) return received === signature
      ? { ok: true, duplicate: true } : { ok: false, error: "Intent ID already used for a different command." };
    if (meta.revision !== this.revision) return { ok: false, error: "Room changed. Try again with the latest state." };
    const before = { state: structuredClone(this.state), rngCursor: this.rng.cursor, at: this.scheduler.now() };
    try {
      this.apply(command);
    } catch (error) {
      this.state = before.state;
      this.rng = new Rng(before.rngCursor);
      return { ok: false, error: error instanceof Error ? error.message : "Invalid command." };
    }
    if (checkpointed.has(command.type)) {
      this.checkpoints.push(before);
      if (this.checkpoints.length > 32) this.checkpoints.shift();
    }
    this.receipts.set(meta.intentId, signature);
    this.publish(command.type);
    return { ok: true };
  }

  private publish(action: string) {
    this.revision++;
    this.log.push({ revision: this.revision, at: this.scheduler.now(), action });
    if (this.log.length > 150) this.log.shift();
    this.schedule();
    for (const listener of this.listeners) listener();
  }

  private schedule() {
    if (this.alarm !== null) this.scheduler.clear(this.alarm);
    this.alarm = null;
    if (this.state.paused) return;
    const deadline = this.state.phaseEndsAt ?? this.state.timer.endsAt;
    if (deadline === null) return;
    this.alarm = this.scheduler.set(() => {
      this.alarm = null;
      if (this.state.phaseEndsAt !== null) this.advanceAnimation();
      else this.state.timer = { ...this.state.timer, status: "EXPIRED", remainingMs: 0, endsAt: null };
      this.publish("clock");
    }, Math.max(0, deadline - this.scheduler.now()));
  }

  private phase(...allowed: Phase[]) {
    check(allowed.includes(this.state.phase), "That action isn’t available in this phase.");
  }

  private team(id: string | null): Team {
    const team = this.state.teams.find(t => t.id === id);
    check(team, "Unknown team.");
    return team;
  }

  private stage(phase: Phase, durationMs?: number) {
    this.state.phase = phase;
    this.state.phaseEndsAt = durationMs === undefined ? null : this.scheduler.now() + durationMs;
    this.state.pausedPhaseMs = null;
  }

  private setChallenge() {
    const s = this.state;
    const team = this.team(s.activeTeamId);
    check(s.landingTier, "No challenge tile.");
    try {
      const challenge = drawChallenge(s.landingTier, {
        teamCount: s.teams.length, memberCount: team.memberCount,
      }, s.challengeHistory, this.rng);
      const duration = challengePublic(challenge).durationSeconds;
      challengePrivate(challenge);
      s.challenge = challenge;
      s.timer = idleTimer((duration ?? 0) * 1000);
    } catch (error) {
      // A damaged content pack must leave a playable turn with Replace / Skip.
      console.warn("Unable to load challenge for", s.landingTier, error instanceof Error ? error.name : "");
      s.challenge = null;
      s.timer = idleTimer();
    }
    this.stage("CHALLENGE_BRIEF");
  }

  private move(team: Team, requested: number, kind: Movement["kind"]) {
    const from = team.tileIndex;
    const to = Math.max(0, Math.min(this.board.finishIndex, requested));
    const step = this.state.settings.reducedMotion ? MOVE_MS_PER_STEP_REDUCED : MOVE_MS_PER_STEP;
    const durationMs = kind === "ADJUST" ? 0 : Math.max(100, Math.abs(to - from) * step);
    team.tileIndex = to;
    this.state.lastMove = { id: "move-" + (this.revision + 1), teamId: team.id, from, to, kind, durationMs };
    return durationMs;
  }

  private advanceAnimation() {
    const s = this.state;
    const team = this.team(s.activeTeamId);
    switch (s.phase) {
      case "ROLL_ACCEPTED": {
        const ms = this.move(team, s.diceOrigin! + s.diceResult!, "DICE");
        s.landingIndex = team.tileIndex;
        const tile = this.board.tiles[team.tileIndex];
        if (tile === "FINISH") { this.win(team.id); break; }
        check(tile !== "START", "Invalid roll destination.");
        s.landingTier = tile;
        this.stage("DICE_MOVEMENT", ms);
        break;
      }
      case "DICE_MOVEMENT": this.setChallenge(); break;
      case "CHALLENGE_RESULT": {
        if (s.outcome === "VOID") { this.stage("TURN_END"); break; }
        const sign = s.outcome === "SUCCESS" ? 1 : -1;
        const ms = this.move(team, s.landingIndex! + sign * STEP_DELTA[s.landingTier!], "SCORE");
        if (team.tileIndex === this.board.finishIndex) { this.win(team.id); break; }
        this.stage("SCORE_MOVEMENT", ms);
        break;
      }
      case "SCORE_MOVEMENT":
        if (s.outcome === "FAILURE") {
          beginForfeit(s.deck, s.landingTier!, team.id, team.memberCount);
          this.stage("FORFEIT_DRAW");
        } else this.stage("TURN_END");
        break;
      default: throw new Error("Unexpected scheduled phase.");
    }
  }

  private win(id: string) {
    this.state.winnerId = id;
    this.stage("GAME_OVER");
  }

  private nextTurn() {
    const s = this.state;
    const teamId = s.turnOrder[s.turnNumber % s.turnOrder.length];
    expireForfeits(s.deck, teamId);
    s.deck.active = null;
    s.activeTeamId = teamId;
    s.turnNumber++;
    s.landingTier = null;
    s.landingIndex = null;
    s.diceOrigin = null;
    s.diceResult = null;
    s.lastMove = null;
    s.challenge = null;
    s.outcome = null;
    s.timer = idleTimer();
    this.stage("WAITING_FOR_ROLL");
  }

  private timerControl(action: "START" | "PAUSE" | "RESET") {
    const timer = this.state.timer;
    check(timer.durationMs > 0, "This challenge has no countdown.");
    switch (action) {
      case "START":
        check(timer.status === "IDLE" || timer.status === "PAUSED", "Reset the timer before restarting it.");
        timer.status = "RUNNING";
        timer.endsAt = this.scheduler.now() + timer.remainingMs;
        break;
      case "PAUSE":
        check(timer.status === "RUNNING", "The timer is not running.");
        timer.remainingMs = Math.max(0, timer.endsAt! - this.scheduler.now());
        timer.endsAt = null;
        timer.status = "PAUSED";
        break;
      case "RESET": this.state.timer = idleTimer(timer.durationMs); break;
      default: throw new Error("Unknown timer control.");
    }
  }

  private resolve(outcome: Outcome) {
    const s = this.state;
    this.phase("CHALLENGE_BRIEF", "CHALLENGE_ACTIVE");
    check(s.challenge !== null || outcome === "VOID", "Replace or skip the unavailable challenge.");
    s.outcome = outcome;
    if (s.timer.status === "RUNNING") this.timerControl("PAUSE");
    this.stage("CHALLENGE_RESULT", s.settings.reducedMotion ? 160 : 1150);
  }

  private apply(command: HostCommand) {
    const s = this.state;
    if (s.paused) check(["resume", "undo", "end", "settings"].includes(command.type), "Resume the game first.");
    switch (command.type) {
      case "team-upsert": {
        this.phase("LOBBY");
        check(typeof command.name === "string" && command.name.trim().length >= 1 && command.name.trim().length <= 48,
          "Choose a team name between 1 and 48 characters.");
        check(command.memberCount === undefined || (Number.isSafeInteger(command.memberCount) && command.memberCount > 0), "Headcount must be a positive whole number.");
        check(command.color === undefined || PAWN_COLORS.some(c => c.id === command.color), "Unknown mascot color.");
        const team = command.teamId !== undefined ? this.team(command.teamId) : null;
        const name = command.name.trim();
        if (team) {
          team.name = name;
          team.color = command.color ?? team.color;
          team.memberCount = command.memberCount;
        } else {
          const id = randomId();
          s.teams.push({
            id, name, color: command.color ?? PAWN_COLORS[s.teams.length % PAWN_COLORS.length].id,
            memberCount: command.memberCount, tileIndex: 0,
          });
          s.turnOrder.push(id);
        }
        break;
      }
      case "team-remove":
        this.phase("LOBBY");
        this.team(command.teamId);
        s.teams = s.teams.filter(t => t.id !== command.teamId);
        s.turnOrder = s.turnOrder.filter(id => id !== command.teamId);
        break;
      case "team-reorder":
        this.phase("LOBBY");
        check(Array.isArray(command.teamIds) && command.teamIds.length === s.teams.length &&
          new Set(command.teamIds).size === s.teams.length && command.teamIds.every(id => s.turnOrder.includes(id)),
          "Order must contain each team exactly once.");
        s.turnOrder = [...command.teamIds];
        break;
      case "settings":
        check(["reducedMotion", "highContrast", "muted", "volume"].some(key => Object.hasOwn(command, key)), "Choose a display setting.");
        if (command.volume !== undefined) {
          check(typeof command.volume === "number" && Number.isFinite(command.volume) && command.volume >= 0 && command.volume <= 1, "Volume must be between 0 and 1.");
          s.settings.volume = Math.round(command.volume * 100) / 100;
        }
        for (const key of ["reducedMotion", "highContrast", "muted"] as const) {
          if (command[key] !== undefined) {
            check(typeof command[key] === "boolean", "Invalid setting.");
            s.settings[key] = command[key]!;
          }
        }
        break;
      case "configure-deck":
        this.phase("LOBBY");
        check(Array.isArray(command.disabledCardIds) && command.disabledCardIds.every(id => FORFEITS.some(f => f.id === id)),
          "Unknown forfeit card.");
        s.disabledCardIds = [...new Set(command.disabledCardIds)];
        s.deck = createForfeits(s.disabledCardIds);
        break;
      case "start":
        this.phase("LOBBY");
        check(s.teams.length >= 2, "Add at least two teams to start.");
        this.nextTurn();
        break;
      case "submit-roll":
        this.phase("WAITING_FOR_ROLL");
        check(Number.isInteger(command.value) && command.value >= 1 && command.value <= 6, "Enter the physical die value from 1 to 6.");
        s.diceResult = command.value;
        s.diceOrigin = this.team(s.activeTeamId).tileIndex;
        this.stage("ROLL_ACCEPTED", s.settings.reducedMotion ? 150 : 850);
        break;
      case "challenge-start":
        this.phase("CHALLENGE_BRIEF");
        check(s.challenge !== null, "Replace or skip the unavailable challenge.");
        this.stage("CHALLENGE_ACTIVE");
        if (s.timer.durationMs) this.timerControl("START");
        break;
      case "timer-control":
        this.phase("CHALLENGE_ACTIVE");
        this.timerControl(command.action);
        break;
      case "challenge-action": {
        this.phase("CHALLENGE_ACTIVE");
        check(s.challenge && command.control && typeof command.control.action === "string", "Invalid challenge control.");
        const effect = applyChallengeAction(s.challenge, command.control, s.challengeHistory, this.rng);
        if (effect.resetTimer) {
          s.timer = idleTimer((challengePublic(s.challenge).durationSeconds ?? 0) * 1000);
          if (s.timer.durationMs) this.timerControl("START");
        }
        break;
      }
      case "challenge-replace":
        this.phase("CHALLENGE_BRIEF", "CHALLENGE_ACTIVE");
        this.setChallenge();
        break;
      case "challenge-skip": this.resolve("VOID"); break;
      case "challenge-resolve":
        this.phase("CHALLENGE_ACTIVE");
        check(command.outcome === "SUCCESS" || command.outcome === "FAILURE", "Choose Pass or Fail.");
        this.resolve(command.outcome);
        break;
      case "forfeit-action": {
        const control: ForfeitAction = command.control;
        check(control && typeof control.type === "string", "Invalid forfeit control.");
        if (control.type !== "END_REMINDER") this.phase("FORFEIT_DRAW", "FORFEIT_ACTIVE");
        actForfeit(s.deck, control, this.rng);
        if (control.type !== "END_REMINDER") {
          const view = getForfeitView(s.deck, true);
          this.stage(view?.status === "DONE" ? "TURN_END" : "FORFEIT_ACTIVE");
        }
        break;
      }
      case "next-team":
        this.phase("TURN_END");
        this.nextTurn();
        break;
      case "adjust-position":
        this.phase("WAITING_FOR_ROLL", "TURN_END");
        check(Number.isInteger(command.tileIndex) && command.tileIndex >= 0 &&
          command.tileIndex <= this.board.finishIndex, "Position is outside the board.");
        this.move(this.team(command.teamId), command.tileIndex, "ADJUST");
        break;
      case "pause":
        this.phase("WAITING_FOR_ROLL", "ROLL_ACCEPTED", "DICE_MOVEMENT", "CHALLENGE_BRIEF", "CHALLENGE_ACTIVE", "CHALLENGE_RESULT", "SCORE_MOVEMENT", "FORFEIT_DRAW", "FORFEIT_ACTIVE", "TURN_END");
        s.resumeTimer = s.timer.status === "RUNNING";
        if (s.resumeTimer) this.timerControl("PAUSE");
        s.pausedPhaseMs = s.phaseEndsAt === null ? null : Math.max(0, s.phaseEndsAt - this.scheduler.now());
        s.phaseEndsAt = null;
        s.paused = true;
        break;
      case "resume":
        check(s.paused, "The game is already running.");
        s.paused = false;
        if (s.resumeTimer) this.timerControl("START");
        s.resumeTimer = false;
        s.phaseEndsAt = s.pausedPhaseMs === null ? null : this.scheduler.now() + s.pausedPhaseMs;
        s.pausedPhaseMs = null;
        break;
      case "undo": {
        const previous = this.checkpoints.pop();
        check(previous, "There’s no game action to undo.");
        const elapsed = this.scheduler.now() - previous.at;
        this.state = previous.state;
        if (this.state.phaseEndsAt !== null) this.state.phaseEndsAt += elapsed;
        if (this.state.timer.endsAt !== null) this.state.timer.endsAt += elapsed;
        this.rng = new Rng(previous.rngCursor);
        break;
      }
      case "end":
        check(s.phase !== "GAME_OVER" && s.phase !== "LOBBY", "No active race.");
        s.paused = false;
        s.timer = idleTimer();
        this.stage("GAME_OVER");
        break;
      case "restart":
        this.phase("GAME_OVER");
        this.state = {
          ...setupState(), settings: s.settings, teams: s.teams.map(t => ({ ...t, tileIndex: 0 })),
          turnOrder: s.turnOrder, disabledCardIds: s.disabledCardIds, deck: createForfeits(s.disabledCardIds)
        };
        this.checkpoints.length = 0;
        break;
      default: throw new Error("Unknown host command.");
    }
  }
}
