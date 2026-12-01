import { describe, expect, it } from "vitest";
import { WorldAdapter, commandsFor, toWorldViewModel } from "../../client/src/state/world-adapter";
import type { ChaosRenderer, WorldCommand, WorldViewModel } from "../../shared/renderer-contract";
import type { RoomSnapshot } from "../../shared/game-events";

class MockRenderer implements ChaosRenderer {
  models: WorldViewModel[] = [];
  commands: WorldCommand[] = [];
  failDispatch = false;
  async mount() {}
  setViewModel(m: WorldViewModel) {
    this.models.push(m);
  }
  async dispatch(c: WorldCommand) {
    if (this.failDispatch) throw new Error("boom");
    this.commands.push(c);
  }
  resize() {}
  dispose() {}
}

function snap(over: Partial<RoomSnapshot>): RoomSnapshot {
  return {
    schemaVersion: 1, buildVersion: "t", revision: 1, roomCode: "ABCD", phase: "WAITING_FOR_ROLL", paused: false,
    pauseRequestedBy: null, serverNow: 0,
    settings: { contentMode: "MIXED", boardLength: 24, reducedMotion: false, highContrast: false, muted: false },
    board: ["START", ...Array(22).fill("GREEN"), "FINISH"],
    players: [{ id: "a", name: "A", color: "lime", tileIndex: 0, connected: true, ready: true, finished: false }],
    turnOrder: ["a"], turnNumber: 1, activePlayerId: "a", diceResult: null, lastMove: null, landingTier: null,
    activeMiniGame: null, miniGameProgress: null, majority: null, miniGameResult: null, activeForfeitId: null,
    forfeitDeclined: [], ongoingForfeits: [], winnerId: null, pendingWinnerId: null, continueForFun: false,
    minPlayers: 3, phaseEndsAt: null, notice: null, hostPlayerId: "a",
    screen: { connected: true, renderer: "2d", detail: "" }, ...over,
  };
}

const hex = () => "#fff";

describe("world adapter", () => {
  it("maps snapshot to the contract view model", () => {
    const vm = toWorldViewModel(snap({ phase: "MINIGAME_ACTIVE" }), hex);
    expect(vm.phase).toBe("MINIGAME");
    expect(vm.board.tileCount).toBe(24);
    expect(vm.players[0].isActive).toBe(true);
  });

  it("emits die and move commands from the authoritative result", () => {
    expect(commandsFor(snap({ phase: "ROLLING", diceResult: 4 }))[0]).toMatchObject({ type: "ANIMATE_DIE", result: 4 });
    const mv = commandsFor(snap({ phase: "MOVING", diceResult: 4, lastMove: { turnNumber: 1, playerId: "a", from: 0, to: 4 } }));
    expect(mv[0]).toMatchObject({ type: "MOVE_PAWN", from: 0, to: 4 });
  });

  it("drops stale revisions and dedupes commands", () => {
    const r = new MockRenderer();
    const a = new WorldAdapter(r, hex);
    a.apply(snap({ revision: 1 }));
    a.apply(snap({ revision: 2, phase: "ROLLING", diceResult: 3 }));
    a.apply(snap({ revision: 3, phase: "ROLLING", diceResult: 3 }));
    a.apply(snap({ revision: 2, phase: "WAITING_FOR_ROLL" }));
    expect(r.commands.filter((c) => c.type === "ANIMATE_DIE")).toHaveLength(1);
    expect(r.models.map((m) => m.revision)).toEqual([1, 2, 3]);
  });

  it("does not replay animations on the first snapshot after mount", () => {
    const r = new MockRenderer();
    const a = new WorldAdapter(r, hex);
    a.apply(snap({ revision: 10, phase: "ROLLING", diceResult: 6 }));
    expect(r.commands.filter((c) => c.type === "ANIMATE_DIE")).toHaveLength(0);
    expect(r.models).toHaveLength(1);
  });

  it("survives a renderer that rejects commands", async () => {
    const r = new MockRenderer();
    r.failDispatch = true;
    const errors: string[] = [];
    const a = new WorldAdapter(r, hex, (e) => errors.push(e));
    a.apply(snap({ revision: 1 }));
    a.apply(snap({ revision: 2, phase: "ROLLING", diceResult: 2 }));
    await new Promise((res) => setTimeout(res, 0));
    expect(errors.length).toBeGreaterThan(0);
    expect(r.models).toHaveLength(2);
  });
});
