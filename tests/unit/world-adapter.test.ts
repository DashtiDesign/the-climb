import { describe, expect, it } from "vitest";
import { WorldAdapter, commandsFor, toWorldViewModel } from "../../client/src/state/world-adapter";
import { STANDARD_BOARD, BIOMES } from "../../shared/board";
import type { ChaosRenderer, WorldCommand, WorldViewModel } from "../../shared/renderer-contract";
import type { RoomSnapshot } from "../../shared/game-events";

class MockRenderer implements ChaosRenderer {
  models: WorldViewModel[] = [];
  commands: WorldCommand[] = [];
  fail = false;
  async mount() {}
  setViewModel(model: WorldViewModel) { this.models.push(model); }
  async dispatch(command: WorldCommand) {
    if (this.fail) throw new Error("Graphics lost");
    this.commands.push(command);
  }
  resize() {}
  dispose() {}
}

const diceMove = { id: "first", kind: "DICE", teamId: "a", from: 0, to: 3, durationMs: 600 } as const;
function snap(over: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    schemaVersion: 2, buildVersion: "test", revision: 1, roomCode: "ABCD", phase: "WAITING_FOR_ROLL", paused: false, serverNow: 0,
    settings: { reducedMotion: false, highContrast: false, muted: false }, board: STANDARD_BOARD,
    teams: [{ id: "a", name: "A", color: "lime", tileIndex: 3 }], activeTeamId: "a", turnOrder: ["a"],
    turnNumber: 1, round: 1, diceResult: null, diceOrigin: null, landingIndex: null, landingTier: null,
    challenge: null, lastMove: null, outcome: null, timer: { status: "IDLE", remainingMs: 0, durationMs: 0, endsAt: null },
    forfeit: null, reminders: [], winnerId: null, phaseEndsAt: null, ...over,
  };
}
const hex = () => "#7cff4f";

describe("renderer contract v2", () => {
  it("maps all 49 distinct shared positions and the six biome distributions", () => {
    const vm = toWorldViewModel(snap({ phase: "CHALLENGE_ACTIVE", landingTier: "YELLOW" }), hex);
    expect(vm.phase).toBe("CHALLENGE");
    expect(vm.board.tileCount).toBe(49);
    expect(vm.board.finishIndex).toBe(48);
    expect(vm.board.tiles[0]).toBe("START");
    expect(vm.board.tiles[48]).toBe("FINISH");
    expect(new Set(vm.board.positions.map(p => [p.x, p.y, p.z].join(","))).size).toBe(49);
    const counts = BIOMES.map(({id}) => ["GREEN", "YELLOW", "RED"].map(tier =>
      vm.board.tiles.filter((t, i) => t === tier && vm.board.positions[i].biome === id).length));
    expect(counts).toEqual([[5,2,1],[3,3,2],[3,3,2],[2,3,3],[1,3,4],[1,2,4]]);
    expect(vm.teams[0]).toMatchObject({ id: "a", mascotId: "lime", tileIndex: 3 });
    expect(vm.landingTier).toBe("YELLOW");
  });
  it("deduplicates the physical die and rejects stale revisions", () => {
    const r = new MockRenderer(), a = new WorldAdapter(r, hex);
    a.apply(snap());
    a.apply(snap({revision: 2, phase: "ROLL_ACCEPTED", diceResult: 4}));
    a.apply(snap({revision: 3, phase: "ROLL_ACCEPTED", diceResult: 4}));
    a.apply(snap({revision: 2}));
    expect(r.commands.filter(c => c.type === "ANIMATE_DIE")).toMatchObject([{result: 4}]);
    expect(r.models.map(m => m.revision)).toEqual([1,2,3]);
  });
  it("dispatches distinct dice and score hops, even after a terminal move", () => {
    const r = new MockRenderer(), a = new WorldAdapter(r, hex);
    a.apply(snap());
    a.apply(snap({revision: 2, phase: "DICE_MOVEMENT", lastMove: diceMove}));
    const score = { ...diceMove, kind: "SCORE", id: "second", from: 3, to: 0 } as const;
    const result = snap({revision: 3, phase: "FORFEIT_DRAW", landingTier: "RED",
      lastMove: score, teams: [{id: "a", color: "lime", name: "A", tileIndex: 0}]});
    a.apply(result);
    a.apply({...result, revision: 4});
    expect(r.commands.filter(c => c.type === "MOVE_PAWN")).toMatchObject([
      {from: 0, to: 3, teamId: "a"}, {from: 3, to: 0, durationMs: 600},
    ]);
    expect(commandsFor(snap({phase: "GAME_OVER", winnerId: "a", lastMove: {...diceMove, from: 47, to: 48},
      teams: [{id:"a", name:"A", color:"lime", tileIndex:48}]})).map(c => c.type)).toEqual(["MOVE_PAWN","PLAY_EFFECT"]);
  });
  it("snaps the first model after mounting or reconnecting", () => {
    const r = new MockRenderer(), a = new WorldAdapter(r, hex);
    a.apply(snap({phase:"DICE_MOVEMENT", lastMove: diceMove}));
    a.resync();
    a.apply(snap({revision: 4, phase:"ROLL_ACCEPTED", diceResult: 6}));
    expect(r.commands.map(c => c.type)).toEqual(["SET_REDUCED_MOTION"]);
    expect(r.models).toHaveLength(2);
  });
  it("accepts further state when a visual command fails", async () => {
    const r = new MockRenderer(), errors: string[] = [];
    r.fail = true;
    const a = new WorldAdapter(r, hex, e => errors.push(e));
    a.apply(snap()); a.apply(snap({revision: 2, phase: "ROLL_ACCEPTED", diceResult: 2}));
    await Promise.resolve();
    expect(errors.length).toBeGreaterThan(0);
    expect(r.models).toHaveLength(2);
  });
});
