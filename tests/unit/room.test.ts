import { describe, expect, it, beforeEach } from "vitest";
import { loadContentOrThrow } from "../../scripts/load-content";
import { Room, TIMING, type Scheduler } from "../../server/room";
import type { RoomSnapshot } from "../../shared/game-events";

const content = loadContentOrThrow();

class FakeScheduler implements Scheduler {
  t = 1_000_000;
  private q: Array<{ at: number; fn: () => void; id: number }> = [];
  private id = 0;
  now() {
    return this.t;
  }
  set(fn: () => void, ms: number) {
    const id = ++this.id;
    this.q.push({ at: this.t + ms, fn, id });
    return id;
  }
  clear(h: unknown) {
    this.q = this.q.filter((x) => x.id !== h);
  }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at);
      const next = this.q[0];
      if (!next || next.at > end) break;
      this.q.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

let intent = 0;
const iid = () => `i${++intent}`;

function setup(n = 3, seed = 42) {
  const sched = new FakeScheduler();
  const snaps: RoomSnapshot[] = [];
  const room = new Room("TEST", content, (r) => snaps.push(r.snapshot()), sched, seed);
  const colors = ["lime", "flame", "gold", "sky", "violet", "pink", "tangerine", "mint"] as const;
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = room.join(`P${i}`, colors[i]);
    if (!r.ok) throw new Error(r.error);
    ids.push(r.data!.playerId);
    room.handle("player:ready", { intentId: iid(), ready: true }, { role: "player", playerId: r.data!.playerId });
  }
  const host = { role: "host" as const };
  const snap = () => room.snapshot();
  const asActive = () => ({ role: "player" as const, playerId: snap().activePlayerId! });
  return { room, sched, ids, host, snap, asActive, snaps };
}

function startAndReachRoll(s: ReturnType<typeof setup>) {
  expect(s.room.handle("game:start", { intentId: iid() }, s.host).ok).toBe(true);
  s.sched.advance(TIMING.starting + TIMING.turnIntro + 10);
  expect(s.snap().phase).toBe("WAITING_FOR_ROLL");
}

function rollToBrief(s: ReturnType<typeof setup>) {
  expect(s.room.handle("turn:roll", { intentId: iid() }, s.asActive()).ok).toBe(true);
  s.sched.advance(TIMING.rolling + TIMING.moveBase + 6 * TIMING.movePerStep + 10);
  expect(s.snap().phase).toBe("MINIGAME_BRIEF");
}

describe("lobby", () => {
  it("dedupes names and blocks duplicate colours", () => {
    const s = setup(1);
    const a = s.room.join("P0", "flame");
    expect(a.ok && a.data!.name).toBe("P0 2");
    expect(s.room.join("Zed", "lime").ok).toBe(false);
  });
  it("requires at least three Ready players", () => {
    const s = setup(2);
    expect(s.room.handle("game:start", { intentId: iid() }, s.host).ok).toBe(false);
  });
  it("only host can start", () => {
    const s = setup(3);
    expect(s.room.handle("game:start", { intentId: iid() }, { role: "player", playerId: s.ids[0] }).ok).toBe(false);
  });
});

describe("turn flow", () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup(3);
    startAndReachRoll(s);
  });

  it("only the active player can roll and the roll is 1..6", () => {
    const active = s.snap().activePlayerId!;
    const other = s.ids.find((id) => id !== active)!;
    expect(s.room.handle("turn:roll", { intentId: iid() }, { role: "player", playerId: other }).ok).toBe(false);
    const r = s.room.handle("turn:roll", { intentId: iid() }, s.asActive());
    expect(r.ok).toBe(true);
    const d = s.snap().diceResult!;
    expect(d).toBeGreaterThanOrEqual(1);
    expect(d).toBeLessThanOrEqual(6);
  });

  it("duplicate roll intents are idempotent", () => {
    const id = iid();
    s.room.handle("turn:roll", { intentId: id }, s.asActive());
    const rev = s.snap().revision;
    const dup = s.room.handle("turn:roll", { intentId: id }, s.asActive());
    expect(dup.ok && dup.duplicate).toBe(true);
    expect(s.snap().revision).toBe(rev);
  });

  it("moves the pawn by the roll and selects a mini-game with the landing tier", () => {
    const active = s.snap().activePlayerId!;
    rollToBrief(s);
    const snap = s.snap();
    const p = snap.players.find((x) => x.id === active)!;
    expect(p.tileIndex).toBe(snap.diceResult);
    const tile = snap.board[p.tileIndex];
    expect(snap.activeMiniGame!.difficulty).toBe(tile === "RED" ? "RED" : "GREEN");
  });

  it("success ends the turn without a forfeit and rotates players", () => {
    const first = s.snap().activePlayerId;
    rollToBrief(s);
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    s.room.handle("minigame:result", { intentId: iid(), outcome: "SUCCESS", attempt: 1 }, s.asActive());
    s.sched.advance(TIMING.result + TIMING.turnEnd + 10);
    const snap = s.snap();
    expect(snap.activeForfeitId).toBeNull();
    expect(snap.activePlayerId).not.toBe(first);
    expect(snap.activePlayerId).toBe(snap.turnOrder[1]);
  });

  it("failure draws one forfeit from the matching deck; host Done ends the turn", () => {
    rollToBrief(s);
    const tier = s.snap().activeMiniGame!.difficulty;
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    s.room.handle("minigame:result", { intentId: iid(), outcome: "FAILURE", attempt: 1 }, s.asActive());
    s.sched.advance(TIMING.result + TIMING.forfeitDraw + 10);
    const snap = s.snap();
    expect(snap.phase).toBe("FORFEIT_DECISION");
    const card = content.forfeits.find((f) => f.id === snap.activeForfeitId)!;
    expect(card.tier).toBe(tier);
    expect(s.room.handle("host:complete-forfeit", { intentId: iid() }, s.host).ok).toBe(true);
    s.sched.advance(TIMING.turnEnd + 10);
    expect(s.snap().phase).toBe("TURN_INTRO");
  });

  it("void results never draw a forfeit, and host skip is a void", () => {
    rollToBrief(s);
    s.room.handle("host:skip-content", { intentId: iid() }, s.host);
    expect(s.snap().miniGameResult).toBe("VOID");
    s.sched.advance(TIMING.result + 10);
    expect(s.snap().activeForfeitId).toBeNull();
    expect(s.snap().phase).toBe("TURN_END");
  });

  it("rejects stale or invalid mini-game results", () => {
    rollToBrief(s);
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    expect(s.room.handle("minigame:result", { intentId: iid(), outcome: "WIN" }, s.asActive()).ok).toBe(false);
    expect(s.room.handle("minigame:result", { intentId: iid(), outcome: "SUCCESS", attempt: 9 }, s.asActive()).ok).toBe(false);
  });

  it("pausing during a mini-game sends it back to the brief", () => {
    rollToBrief(s);
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    s.room.handle("host:pause", { intentId: iid() }, s.host);
    expect(s.snap().phase).toBe("MINIGAME_BRIEF");
    expect(s.snap().activeMiniGame!.attempt).toBe(2);
    expect(s.room.handle("minigame:start", { intentId: iid() }, s.asActive()).ok).toBe(false);
    s.room.handle("host:resume", { intentId: iid() }, s.host);
    expect(s.room.handle("minigame:start", { intentId: iid() }, s.asActive()).ok).toBe(true);
  });

  it("pause freezes timers", () => {
    s.room.handle("turn:roll", { intentId: iid() }, s.asActive());
    s.room.handle("host:pause", { intentId: iid() }, s.host);
    s.sched.advance(60_000);
    expect(s.snap().phase).toBe("ROLLING");
    s.room.handle("host:resume", { intentId: iid() }, s.host);
    s.sched.advance(TIMING.rolling + 10);
    expect(s.snap().phase).toBe("MOVING");
  });
});

describe("win condition", () => {
  it("clamps at tile 23 and ends after the challenge resolves", () => {
    const s = setup(3);
    startAndReachRoll(s);
    s.room.handle("host:debug", { intentId: iid(), action: "JUMP_NEAR_FINISH" }, s.host);
    // Roll until someone finishes.
    for (let guard = 0; guard < 50 && s.snap().phase !== "GAME_OVER"; guard++) {
      if (s.snap().phase === "WAITING_FOR_ROLL") rollToBrief(s);
      if (s.snap().phase === "MINIGAME_BRIEF") {
        s.room.handle("host:debug", { intentId: iid(), action: "FORCE_SUCCESS" }, s.host);
        expect(s.snap().phase).toBe("MINIGAME_RESULT");
      }
      s.sched.advance(TIMING.result + TIMING.turnEnd + TIMING.turnIntro + 20);
    }
    const snap = s.snap();
    expect(snap.phase).toBe("GAME_OVER");
    const w = snap.players.find((p) => p.id === snap.winnerId)!;
    expect(w.tileIndex).toBe(23);
    expect(snap.players.every((p) => p.tileIndex <= 23)).toBe(true);
  });
});

describe("content and repeats", () => {
  it("does not repeat a mini-game within 6 others", () => {
    const s = setup(4, 7);
    startAndReachRoll(s);
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      if (s.snap().phase !== "WAITING_FOR_ROLL") break;
      // Keep everyone off the finish so the game continues.
      rollToBrief(s);
      seen.push(s.snap().activeMiniGame!.id);
      s.room.handle("host:skip-content", { intentId: iid() }, s.host);
      s.sched.advance(TIMING.result + TIMING.turnEnd + TIMING.turnIntro + 20);
      for (const id of s.ids) {
        const p = s.room.getPlayer(id)!;
        p.tileIndex = 0;
      }
    }
    expect(seen.length).toBeGreaterThan(10);
    for (let i = 0; i < seen.length; i++) {
      const window = seen.slice(Math.max(0, i - 6), i);
      expect(window).not.toContain(seen[i]);
    }
  });

  it("excludes majority_mind with fewer than three connected players", () => {
    const s = setup(3);
    s.room.disconnect(s.ids[2]);
    expect(s.room.eligibleMiniGames().map((g) => g.id)).not.toContain("majority_mind");
  });

  it("Green-only mode converts Red tiles and only draws Green", () => {
    const s = setup(3);
    s.room.handle("host:settings", { intentId: iid(), contentMode: "GREEN_ONLY" }, s.host);
    expect(s.snap().board.includes("RED")).toBe(false);
    startAndReachRoll(s);
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_TIER_RED" }, s.host);
    rollToBrief(s);
    expect(s.snap().activeMiniGame!.difficulty).toBe("GREEN");
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_FAILURE" }, s.host);
    s.sched.advance(TIMING.result + 10);
    expect(content.forfeits.find((f) => f.id === s.snap().activeForfeitId)!.tier).toBe("GREEN");
  });
});

describe("forfeit consent", () => {
  it("Wax Strip can be declined and is replaced by a non-contact Red card; other cards cannot be declined", () => {
    const s = setup(3);
    startAndReachRoll(s);
    // Drive until a Red failure draws Wax Strip, by stacking the deck.
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_TIER_RED" }, s.host);
    rollToBrief(s);
    (s.room as any).decks.RED = ["red_karaoke", "red_wax_strip"];
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_FAILURE" }, s.host);
    s.sched.advance(TIMING.result + TIMING.forfeitDraw + 10);
    expect(s.snap().activeForfeitId).toBe("red_karaoke");
    expect(s.room.handle("forfeit:accept", { intentId: iid(), accept: false }, s.asActive()).ok).toBe(false);
    // Now swap the active card to Wax Strip to test the decline path.
    (s.room as any).activeForfeitId = "red_wax_strip";
    expect(s.room.handle("forfeit:accept", { intentId: iid(), accept: false }, s.asActive()).ok).toBe(true);
    const replacement = s.snap().activeForfeitId!;
    expect(replacement).not.toBe("red_wax_strip");
    const card = content.forfeits.find((f) => f.id === replacement)!;
    expect(card.tier).toBe("RED");
    expect(card.tags).not.toContain("PHYSICAL_CONTACT");
  });

  it("ongoing forfeits are tracked and clear at the player's next turn", () => {
    const s = setup(3);
    startAndReachRoll(s);
    const first = s.snap().activePlayerId!;
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_TIER_GREEN" }, s.host);
    rollToBrief(s);
    (s.room as any).decks.GREEN = ["green_handcuffs"];
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_FAILURE" }, s.host);
    s.sched.advance(TIMING.result + TIMING.forfeitDraw + 10);
    s.room.handle("forfeit:accept", { intentId: iid(), accept: true }, s.asActive());
    expect(s.snap().ongoingForfeits).toEqual([{ playerId: first, forfeitId: "green_handcuffs", name: "The Handcuffs" }]);
    s.room.handle("host:complete-forfeit", { intentId: iid() }, s.host);
    // Skip the other two players' turns.
    for (let i = 0; i < 2; i++) {
      s.sched.advance(TIMING.turnEnd + 10);
      s.room.handle("host:skip-turn", { intentId: iid() }, s.host);
    }
    s.sched.advance(TIMING.turnEnd + 10);
    expect(s.snap().activePlayerId).toBe(first);
    expect(s.snap().ongoingForfeits).toEqual([]);
  });
});

describe("majority mind", () => {
  it("scores by group vote, tie favours the active player", () => {
    const s = setup(3);
    startAndReachRoll(s);
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_TIER_GREEN" }, s.host);
    rollToBrief(s);
    (s.room as any).activeMiniGame.id = "majority_mind";
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    const active = s.snap().activePlayerId!;
    const others = s.ids.filter((x) => x !== active);
    s.room.handle("minigame:input", { intentId: iid(), vote: "a" }, { role: "player", playerId: others[0] });
    s.room.handle("minigame:input", { intentId: iid(), vote: "b" }, { role: "player", playerId: others[1] });
    s.room.handle("minigame:input", { intentId: iid(), vote: "b" }, s.asActive());
    expect(s.snap().majority!.reveal!.matched).toBe(true);
    s.sched.advance(TIMING.majorityReveal + 10);
    expect(s.snap().miniGameResult).toBe("SUCCESS");
  });

  it("times out after the vote window and fails if the guess misses", () => {
    const s = setup(4);
    startAndReachRoll(s);
    s.room.handle("host:debug", { intentId: iid(), action: "FORCE_TIER_GREEN" }, s.host);
    rollToBrief(s);
    (s.room as any).activeMiniGame.id = "majority_mind";
    s.room.handle("minigame:start", { intentId: iid() }, s.asActive());
    const active = s.snap().activePlayerId!;
    const others = s.ids.filter((x) => x !== active);
    s.room.handle("minigame:input", { intentId: iid(), vote: "a" }, { role: "player", playerId: others[0] });
    s.room.handle("minigame:input", { intentId: iid(), vote: "a" }, { role: "player", playerId: others[1] });
    s.room.handle("minigame:input", { intentId: iid(), vote: "b" }, s.asActive());
    s.sched.advance(8000 + 10);
    expect(s.snap().majority!.reveal!.matched).toBe(false);
    s.sched.advance(TIMING.majorityReveal + 10);
    expect(s.snap().miniGameResult).toBe("FAILURE");
  });
});

describe("reconnect", () => {
  it("restores the same player with a valid token only", () => {
    const sched = new FakeScheduler();
    const room = new Room("TEST", content, () => {}, sched, 1);
    const j = room.join("Ana", "lime");
    if (!j.ok) throw new Error();
    room.disconnect(j.data!.playerId);
    expect(room.snapshot().players[0].connected).toBe(false);
    expect(room.rejoin(j.data!.playerId, "nope").ok).toBe(false);
    expect(room.rejoin(j.data!.playerId, j.data!.token).ok).toBe(true);
    expect(room.snapshot().players[0].connected).toBe(true);
  });
});

describe("host on a phone", () => {
  it("first joiner is host, can transfer, and hands off after 30s disconnected", () => {
    const s = setup(3);
    expect(s.snap().hostPlayerId).toBe(s.ids[0]);
    const r = s.room.handle("host:transfer", { intentId: iid(), targetId: s.ids[1] }, { role: "host", playerId: s.ids[0] });
    expect(r.ok).toBe(true);
    expect(s.snap().hostPlayerId).toBe(s.ids[1]);
    s.room.disconnect(s.ids[1]);
    s.sched.advance(29_000);
    expect(s.snap().hostPlayerId).toBe(s.ids[1]);
    s.sched.advance(2_000);
    expect(s.snap().hostPlayerId).not.toBe(s.ids[1]);
  });
  it("host cannot kick themselves", () => {
    const s = setup(3);
    expect(s.room.handle("host:kick", { intentId: iid(), targetId: s.ids[0] }, { role: "host", playerId: s.ids[0] }).ok).toBe(false);
  });
  it("refreshing the active phone mid-game restarts the mini-game", () => {
    const sched = new FakeScheduler();
    const room = new Room("TEST", content, () => {}, sched, 3);
    const toks: Record<string, string> = {};
    for (const [n, c] of [["A", "lime"], ["B", "gold"], ["C", "sky"]] as const) {
      const j = room.join(n, c);
      if (!j.ok) throw new Error();
      toks[j.data!.playerId] = j.data!.token;
      room.handle("player:ready", { intentId: iid(), ready: true }, { role: "player", playerId: j.data!.playerId });
    }
    room.handle("game:start", { intentId: iid() }, { role: "host" });
    sched.advance(TIMING.starting + TIMING.turnIntro + 10);
    const active = room.snapshot().activePlayerId!;
    room.handle("turn:roll", { intentId: iid() }, { role: "player", playerId: active });
    sched.advance(TIMING.rolling + TIMING.moveBase + 6 * TIMING.movePerStep + 10);
    (room as any).activeMiniGame.id = "tap_blitz";
    room.handle("minigame:start", { intentId: iid() }, { role: "player", playerId: active });
    room.disconnect(active);
    room.rejoin(active, toks[active]);
    expect(room.snapshot().phase).toBe("MINIGAME_BRIEF");
    expect(room.snapshot().activeMiniGame!.attempt).toBe(2);
  });
});
