/**
 * OWNED BY GPT ASTRA. Placeholder only.
 *
 * Replace this file (and add ChaosWorld.ts, assets.ts) with the Three.js implementation of
 * `ChaosRenderer` from /shared/renderer-contract.ts. The app calls `createChaosRenderer()`
 * once per TV mount. Returning null, throwing, rejecting `mount`, or emitting a
 * non-recoverable WORLD_ERROR switches the TV to the 2D board without ending the room.
 *
 * Rules: import only from /shared/renderer-contract.ts and three (or R3F). Assets live under
 * `${assetBaseUrl}` (= /assets/world/). See PRD section 12.
 */
import type { ChaosRenderer } from "../../../shared/renderer-contract";

export function createChaosRenderer(): ChaosRenderer | null {
  return null;
}
