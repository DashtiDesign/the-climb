import definition from "../content/board.json";
import type { BiomeId, BoardPoint, TileKind, WorldBoard } from "./renderer-contract";

export const BIOMES: { id: BiomeId; name: string }[] = [
  { id: "MEADOWS", name: "Meadows" },
  { id: "DESERT", name: "Desert" },
  { id: "JUNGLE", name: "Jungle" },
  { id: "SNOW", name: "Frozen Peaks" },
  { id: "VOLCANO", name: "Molten Lands" },
  { id: "SKY_KINGDOM", name: "Sky Kingdom" },
];

// Ordered centreline of the continuous trail in world units. These are also the
// authoritative mapping for the map, pawn travel and biome framing.
const TRAIL: [number, number, number][][] = [
  [
    [-25, 1.55, 19],
    [-21.6, 1.76, 17.6],
    [-18.2, 2.18, 18.5],
    [-15.3, 2.5, 16.1],
    [-15.8, 2.65, 12.6],
    [-18.4, 2.35, 9.4],
    [-13, 2.08, 8.3],
    [-8.2, 2.3, 10.6],
    [-4.1, 2.72, 12.2],
  ],
  [
    [0, 2.94, 13.2],
    [3.9, 3.07, 16.2],
    [8.4, 3.4, 18.1],
    [13.1, 3.92, 16.4],
    [15.9, 4.2, 12.1],
    [20.3, 3.81, 13],
    [23.4, 3.35, 8.7],
    [20.7, 3.72, 4.7],
  ],
  [
    [19.4, 4.1, 0.6],
    [23.7, 4.55, -2],
    [23, 5.4, -6.7],
    [18.5, 5.83, -7.9],
    [16, 5.6, -12.4],
    [11.3, 5.11, -13.3],
    [8.4, 5.3, -9.4],
    [3.8, 5.6, -9.8],
  ],
  [
    [-0.4, 5.97, -10.7],
    [-5.3, 7.16, -7.8],
    [-11.8, 8.82, -5.3],
    [-17.1, 10.45, -8.4],
    [-15.5, 12.1, -12.7],
    [-10.2, 13.5, -12.2],
    [-11.5, 15.3, -17.0],
    [-16.0, 16.7, -20.8],
  ],
  [
    [-16.8, 16.5, -25.5],
    [-21.4, 15.7, -29.7],
    [-22.4, 15.4, -35.7],
    [-17.7, 16.2, -39.2],
    [-12.2, 17.3, -38.5],
    [-10.0, 18.6, -33.6],
    [-5.6, 19.25, -32.7],
    [-1.1, 19.6, -35.8],
  ],
  [
    [3.3, 20.1, -38.1],
    [7.7, 20.8, -41],
    [12.8, 21.5, -39.7],
    [17.0, 22.3, -35.8],
    [22.1, 23.0, -34.7],
    [25.2, 24.0, -38.6],
    [22.7, 25.0, -43.2],
    [17.8, 26.1, -45.5],
  ],
];

const positions: BoardPoint[] = TRAIL.flatMap((points, i) =>
  points.map(([x, y, z]) => ({ x, y, z, biome: BIOMES[i].id })),
);

export const STANDARD_BOARD: WorldBoard = {
  finishIndex: definition.finishIndex,
  tileCount: definition.tileCount,
  tiles: definition.tiles as TileKind[],
  positions: positions,
};

export type { WorldBoard, BoardPoint, BiomeId, TileKind, Tier } from "./renderer-contract";

// Version 2 rooms also existed with six straight terraces. Transfer only that known
// illustration onto the new landscape; team indices and the saved tile colors still apply.
export function restoreBoard(saved?: WorldBoard): WorldBoard {
  if (!saved) return STANDARD_BOARD;
  if (
    saved.tileCount !== STANDARD_BOARD.tileCount ||
    saved.finishIndex !== STANDARD_BOARD.finishIndex ||
    saved.positions.length !== STANDARD_BOARD.tileCount
  )
    return saved;
  const terraceLayout = saved.positions.every((p, i) => {
    const row = Math.floor(Math.max(0, i - 1) / 8);
    const offset = row === 0 ? i / 8 : (i - row * 8 - 1) / 7;
    const t = row % 2 ? 1 - offset : offset;
    const x = (row % 2 ? 0.6 : -0.6) + (t - 0.5) * 17.6;
    const z = 11.5 - row * 5.7 + Math.sin(t * Math.PI * 2 + row * 0.55) * 0.72;
    return (
      p.biome === BIOMES[row].id &&
      Math.abs(p.x - x) < 1e-6 &&
      Math.abs(p.z - z) < 1e-6 &&
      Math.abs(p.y - (1.36 + row * 1.05)) < 1e-6
    );
  });
  return terraceLayout ? { ...saved, positions: STANDARD_BOARD.positions } : saved;
}
