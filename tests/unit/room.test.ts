import { describe, expect, it, vi } from "vitest";
import * as challenges from "../../server/challenges";
import { Room, type Scheduler } from "../../server/room";
import type { HostCommand, Phase } from "../../shared/game-events";

class FakeScheduler implements Scheduler {
  time = 1_000_000;
  private nextId = 0;
  private queue = new Map<number, { at: number; fn: () => void }>();
  now() { return this.time; }
  set(fn: () => void, delay: number) {
    const id = ++this.nextId;
    this.queue.set(id, { at: this.time + delay, fn });
    return id;
  }
  clear(id: unknown) { this.queue.delete(Number(id)); }
  advance(ms: number) {
    const until = this.time + ms;
    for (; ;) {
      const next = [...this.queue].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > until) break;
      this.queue.delete(next[0]);
      this.time = next[1].at;
      next[1].fn();
    }
    this.time = until;
  }
}

function setup() {
  const scheduler = new FakeScheduler();
  const room = new Room("TEST", { scheduler, seed: 81 });
  let intent = 0;
  const snap = () => room.publicSnapshot();
  function send(command: HostCommand) {
    return room.hostCommand("host", command, { intentId: "i" + (++intent), revision: snap().revision });
  }
  function apply(command: HostCommand) { expect(send(command)).toEqual({ ok: true }); }
  function start() {
    apply({ type: "team-upsert", name: "Comets", memberCount: 1 });
    apply({ type: "team-upsert", name: "Clouds", memberCount: 15 });
    apply({ type: "start" });
  }
  function reach(phase: Phase) {
    for (let i = 0; i < 6 && snap().phase !== phase && snap().phaseEndsAt !== null; i++)
      scheduler.advance(Math.max(0, snap().phaseEndsAt! - scheduler.now()));
    expect(snap().phase).toBe(phase);
  }
  const roll = (value: number) => { apply({ type: "submit-roll", value }); reach("CHALLENGE_BRIEF"); };
  return { room, scheduler, snap, send, apply, start, reach, roll };
}

describe("TV volume setting", () => {
  it("stores a 0 to 1 volume and rejects anything else", () => {
    const t = setup();
    t.apply({ type: "settings", volume: 0.35 });
    expect(t.snap().settings.volume).toBe(0.35);
    for (const volume of [-0.1, 1.5, Number.NaN]) expect(t.send({ type: "settings", volume }).ok).toBe(false);
    expect(t.snap().settings.volume).toBe(0.35);
  });
});

describe("host setup and physical roll", () => {
  it("supports a flexible roster, repeated mascots, edits and a stable customized turn order", () => {
    const t = setup();
    t.apply({ type: "team-upsert", name: "First", color: "lime", memberCount: 1 });
    expect(t.send({ type: "start" }).ok).toBe(false);
    t.apply({ type: "team-upsert", name: "Second", color: "lime", memberCount: 20 });
    t.apply({ type: "team-upsert", name: "Temporary" });
    const [a, b, c] = t.snap().turnOrder;
    t.apply({ type: "team-remove", teamId: c });
    t.apply({ type: "team-upsert", teamId: b, name: "Falcons", color: "violet", memberCount: 12 });
    expect(t.send({ type: "team-reorder", teamIds: [a, a] }).ok).toBe(false);
    t.apply({ type: "team-reorder", teamIds: [b, a] });
    t.apply({ type: "start" });
    expect(t.snap()).toMatchObject({ activeTeamId: b, turnOrder: [b, a], turnNumber: 1, round: 1 });
    expect(t.snap().teams[1]).toMatchObject({ id: b, name: "Falcons", memberCount: 12, tileIndex: 0 });
    expect(t.send({ type: "team-remove", teamId: b }).ok).toBe(false);
  });

  it.each([1, 2, 3, 4, 5, 6])("commits physical die value %i exactly once and publishes the supplied movement", value => {
    const t = setup();
    t.start();
    const meta = { revision: t.snap().revision, intentId: "physical" };
    const command = { type: "submit-roll" as const, value };
    expect(t.room.hostCommand("host", command, meta).ok).toBe(true);
    expect(t.room.hostCommand("host", command, meta)).toEqual({ ok: true, duplicate: true });
    expect(t.send(command).ok).toBe(false);
    t.reach("CHALLENGE_BRIEF");
    expect(t.snap()).toMatchObject({
      diceResult: value, diceOrigin: 0, landingIndex: value, landingTier: t.snap().board.tiles[value],
      lastMove: { teamId: t.snap().activeTeamId, from: 0, to: value, kind: "DICE" },
    });
    expect(t.snap().challenge?.id).toBeTruthy();
  });

  it.each([0, 7, -1, 1.5, "3", null])("rejects invalid roll %s without mutations", value => {
    const t = setup();
    t.start();
    const before = t.snap();
    expect(t.send({ type: "submit-roll", value: value as number }).ok).toBe(false);
    expect(t.snap()).toEqual(before);
  });

  it("rejects guest, stale, malformed and legacy intents", () => {
    const t = setup();
    t.start();
    const revision = t.snap().revision;
    const command = { type: "submit-roll" as const, value: 4 };
    expect(t.room.hostCommand("tv", command, { revision, intentId: "x" }).ok).toBe(false);
    expect(t.room.hostCommand("host", command, { revision: revision - 1, intentId: "x" }).ok).toBe(false);
    expect(t.room.hostCommand("host", command, { revision, intentId: "" }).ok).toBe(false);
    expect(t.send({ type: "turn:roll" } as unknown as HostCommand).ok).toBe(false);
    expect(t.snap().revision).toBe(revision);
  });
});

describe("manual resolution, movement and decks", () => {
  for (const [value, tier, delta] of [[1, "GREEN", 1], [2, "YELLOW", 2], [5, "RED", 3]] as const) {
    for (const outcome of ["SUCCESS", "FAILURE"] as const) {
      it(tier + " " + outcome + " applies only the original landing's movement", () => {
        const t = setup();
        t.start();
        t.roll(value);
        expect(t.send({ type: "challenge-resolve", outcome }).ok).toBe(false);
        t.apply({ type: "challenge-start" });
        const picked = t.snap().challenge!.id;
        const meta = { revision: t.snap().revision, intentId: "resolve" };
        const command = { type: "challenge-resolve" as const, outcome };
        expect(t.room.hostCommand("host", command, meta).ok).toBe(true);
        expect(t.room.hostCommand("host", command, meta)).toEqual({ ok: true, duplicate: true });
        expect(t.send(command).ok).toBe(false);
        t.reach(outcome === "SUCCESS" ? "TURN_END" : "FORFEIT_DRAW");
        const to = outcome === "SUCCESS" ? value + delta : Math.max(0, value - delta);
        expect(t.snap()).toMatchObject({
          outcome, landingTier: tier, landingIndex: value, challenge: { id: picked }, lastMove: { kind: "SCORE", from: value, to },
          teams: [{ tileIndex: to }, { tileIndex: 0 }],
        });
        if (outcome === "FAILURE") {
          expect(t.snap().forfeit).toMatchObject({ tier, status: "READY", card: null });
          expect(t.send({ type: "next-team" }).ok).toBe(false);
          const draw = { type: "forfeit-action" as const, control: { type: "DRAW" as const } };
          const drawMeta = { revision: t.snap().revision, intentId: "draw" };
          expect(t.room.hostCommand("host", draw, drawMeta).ok).toBe(true);
          const card = t.snap().forfeit!.card!.id;
          expect(t.room.hostCommand("host", draw, drawMeta)).toEqual({ ok: true, duplicate: true });
          expect(t.snap().forfeit!.card!.id).toBe(card);
          expect(t.snap().forfeit!.card!.tier).toBe(tier);
          t.apply({ type: "forfeit-action", control: { type: "WAIVE" } });
        } else expect(t.snap().forfeit).toBeNull();
        expect(t.snap().phase).toBe("TURN_END");
        t.scheduler.advance(300_000);
        const nextMeta = { revision: t.snap().revision, intentId: "advance" };
        const next = { type: "next-team" as const };
        expect(t.room.hostCommand("host", next, nextMeta).ok).toBe(true);
        expect(t.room.hostCommand("host", next, nextMeta)).toEqual({ ok: true, duplicate: true });
        expect(t.snap()).toMatchObject({ turnNumber: 2, round: 1, activeTeamId: t.snap().turnOrder[1], forfeit: null });
      });
    }
  }

  it("replaces a challenge in the same tier and voids without moving or drawing", () => {
    const t = setup();
    t.start();
    t.roll(2);
    const prior = t.snap().challenge!.id;
    t.apply({ type: "challenge-replace" });
    expect(t.snap().challenge!.id).not.toBe(prior);
    expect(t.snap()).toMatchObject({ landingTier: "YELLOW", landingIndex: 2, teams: [{ tileIndex: 2 }, { tileIndex: 0 }] });
    t.apply({ type: "challenge-skip" });
    t.reach("TURN_END");
    expect(t.snap()).toMatchObject({ outcome: "VOID", forfeit: null, lastMove: { kind: "DICE", to: 2 } });
    t.apply({ type: "next-team" });
    t.roll(5);
    t.apply({ type: "challenge-skip" });
    t.reach("TURN_END");
    t.apply({ type: "next-team" });
    expect(t.snap()).toMatchObject({ turnNumber: 3, round: 2, activeTeamId: t.snap().turnOrder[0] });
  });

  it.each(["dice", "bonus"])("clamps overshoot on %s and ends at the first finish", how => {
    const t = setup();
    t.start();
    const id = t.snap().activeTeamId!;
    t.apply({ type: "adjust-position", teamId: id, tileIndex: 46 });
    expect(t.snap()).toMatchObject({ phase: "WAITING_FOR_ROLL", challenge: null, forfeit: null });
    if (how === "dice") t.apply({ type: "submit-roll", value: 6 });
    else {
      t.roll(1);
      t.apply({ type: "challenge-start" });
      t.apply({ type: "challenge-resolve", outcome: "SUCCESS" });
    }
    t.reach("GAME_OVER");
    expect(t.snap()).toMatchObject({
      winnerId: id, turnNumber: 1, round: 1, forfeit: null,
      lastMove: { kind: how === "dice" ? "DICE" : "SCORE", to: 48 },
      teams: [{ tileIndex: 48 }, { tileIndex: 0 }],
    });
    t.apply({ type: "restart" });
    expect(t.snap()).toMatchObject({
      phase: "LOBBY", winnerId: null, turnOrder: [id, t.snap().teams[1].id],
      teams: [{ tileIndex: 0 }, { tileIndex: 0 }],
    });
  });
});

describe("timer, undo and recovery", () => {
  it("preserves saved board layouts and clamps a loss that would cross the start", () => {
    const t = setup();
    t.start();
    const saved = t.room.serialize();
    saved.board.tiles[1] = "RED";
    const room = new Room("TEST", { saved, scheduler: t.scheduler });
    const issue = (command: HostCommand) => room.hostCommand("host", command, {
      revision: room.publicSnapshot().revision, intentId: command.type,
    });
    expect(issue({ type: "submit-roll", value: 1 }).ok).toBe(true);
    t.scheduler.advance(3000);
    expect(issue({ type: "challenge-start" }).ok).toBe(true);
    expect(issue({ type: "challenge-resolve", outcome: "FAILURE" }).ok).toBe(true);
    t.scheduler.advance(3000);
    expect(room.publicSnapshot()).toMatchObject({
      phase: "FORFEIT_DRAW", lastMove: { from: 1, to: 0 }, landingTier: "RED", forfeit: { tier: "RED" },
    });
  });

  it("lets the host replace or skip a broken challenge without scoring", () => {
    const t = setup();
    t.start();
    const broken = vi.spyOn(challenges, "drawChallenge").mockImplementationOnce(() => { throw new Error("Invalid pack"); });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      t.roll(2);
      expect(t.snap()).toMatchObject({ challenge: null, outcome: null, landingIndex: 2, landingTier: "YELLOW" });
      expect(t.send({ type: "challenge-start" }).ok).toBe(false);
      expect(t.send({ type: "challenge-resolve", outcome: "FAILURE" }).ok).toBe(false);
      t.apply({ type: "challenge-replace" });
      expect(t.snap().challenge?.id).toBeTruthy();
      t.apply({ type: "challenge-skip" });
      t.reach("TURN_END");
      expect(t.snap()).toMatchObject({ forfeit: null, teams: [{ tileIndex: 2 }, { tileIndex: 0 }] });
    } finally {
      broken.mockRestore();
      warning.mockRestore();
    }
  });

  it("pauses and resets the challenge clock; expiry never adjudicates", () => {
    const t = setup();
    t.start();
    t.roll(1);
    for (let i = 0; i < 13 && !t.snap().timer.durationMs; i++) t.apply({ type: "challenge-replace" });
    const duration = t.snap().timer.durationMs;
    expect(duration).toBeGreaterThan(1000);
    t.apply({ type: "challenge-start" });
    t.scheduler.advance(500);
    t.apply({ type: "pause" });
    expect(t.snap().timer.remainingMs).toBe(duration - 500);
    t.scheduler.advance(duration * 2);
    expect(t.snap().timer.remainingMs).toBe(duration - 500);
    t.apply({ type: "resume" });
    t.scheduler.advance(200);
    t.apply({ type: "timer-control", action: "PAUSE" });
    expect(t.snap().timer.remainingMs).toBe(duration - 700);
    t.apply({ type: "timer-control", action: "RESET" });
    expect(t.snap().timer.remainingMs).toBe(duration);
    t.apply({ type: "timer-control", action: "START" });
    t.scheduler.advance(duration + 100);
    expect(t.snap()).toMatchObject({ phase: "CHALLENGE_ACTIVE", outcome: null, forfeit: null, timer: { status: "EXPIRED", remainingMs: 0 } });
  });

  it("undo restores the roll, prompt history, deck order and monotonic revision", () => {
    const t = setup();
    t.start();
    t.roll(5);
    const prompt = t.room.hostSnapshot().privateChallenge;
    t.apply({ type: "undo" });
    expect(t.snap()).toMatchObject({ phase: "WAITING_FOR_ROLL", teams: [{ tileIndex: 0 }, { tileIndex: 0 }], diceResult: null });
    t.roll(5);
    expect(t.room.hostSnapshot().privateChallenge).toEqual(prompt);
    t.apply({ type: "challenge-start" });
    t.apply({ type: "challenge-resolve", outcome: "FAILURE" });
    t.reach("FORFEIT_DRAW");
    const draw = { type: "forfeit-action" as const, control: { type: "DRAW" as const } };
    t.apply(draw);
    const card = t.snap().forfeit;
    const rev = t.snap().revision;
    t.apply({ type: "undo" });
    expect(t.snap().revision).toBeGreaterThan(rev);
    expect(t.snap().forfeit).toMatchObject({ status: "READY", card: null });
    t.apply(draw);
    expect(t.snap().forfeit).toEqual(card);
    t.apply({ type: "undo" });
    t.apply({ type: "undo" });
    expect(t.snap()).toMatchObject({ phase: "CHALLENGE_ACTIVE", outcome: null, teams: [{ tileIndex: 5 }, { tileIndex: 0 }] });
    expect(t.room.hostSnapshot().privateChallenge).toEqual(prompt);
  });

  it("restores a serialized room mid-animation and mid-challenge, including command receipts and private clues", () => {
    const t = setup();
    t.start();
    const meta = { revision: t.snap().revision, intentId: "physical" };
    const cmd = { type: "submit-roll" as const, value: 4 };
    t.room.hostCommand("host", cmd, meta);
    t.apply({ type: "pause" });
    t.scheduler.advance(60_000);
    expect(t.snap().phase).toBe("ROLL_ACCEPTED");
    const saved = JSON.parse(JSON.stringify(t.room.serialize()));
    t.room.dispose();
    const r = new Room("TEST", { scheduler: t.scheduler, saved });
    expect(r.hostCommand("host", cmd, meta)).toEqual({ ok: true, duplicate: true });
    expect(r.hostCommand("host", { type: "resume" }, { revision: r.publicSnapshot().revision, intentId: "res" }).ok).toBe(true);
    t.scheduler.advance(30_000);
    expect(r.publicSnapshot()).toMatchObject({ phase: "CHALLENGE_BRIEF", teams: [{ tileIndex: 4 }, { tileIndex: 0 }] });
    const host = r.hostSnapshot();
    expect(host.privateChallenge).not.toBeNull();
    expect(Object.keys(r.publicSnapshot())).not.toEqual(expect.arrayContaining(["privateChallenge"]));
    for (const key of ["rngCursor", "intentReceipts", "checkpoints", "deck", "challengeHistory"])
      expect(r.publicSnapshot()).not.toHaveProperty(key);
    const r2 = new Room("TEST", { scheduler: t.scheduler, saved: JSON.parse(JSON.stringify(r.serialize())) });
    expect(r2.hostSnapshot()).toEqual(host);
  });
});
