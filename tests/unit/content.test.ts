import { expect, it } from "vitest";
import { BIOMES, STANDARD_BOARD } from "../../shared/board";

it("progresses through all six biomes with the playtest tile distribution", () => {
  const totals = [[5,2,1], [3,3,2], [3,3,2], [2,3,3], [1,3,4], [1,2,4]];
  BIOMES.forEach((biome, i) => {
    const tiles = STANDARD_BOARD.tiles.filter((_, index) => STANDARD_BOARD.positions[index].biome === biome.id);
    expect(["GREEN","YELLOW","RED"].map(tier => tiles.filter(t => t === tier).length)).toEqual(totals[i]);
  });
  expect(STANDARD_BOARD.tiles[0]).toBe("START");
  expect(STANDARD_BOARD.tiles[48]).toBe("FINISH");
  expect(STANDARD_BOARD.tileCount).toBe(49);
});

it("keeps the alpine switchbacks and all region boundaries traversable in both directions", () => {
  const trail = STANDARD_BOARD.positions;
  const alpine = trail.filter(p => p.biome === "SNOW");
  expect(alpine.at(-1)!.y - alpine[0].y).toBeGreaterThan(8);
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i-1], b = trail[i];
    expect(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)).toBeLessThan(10);
  }
});
