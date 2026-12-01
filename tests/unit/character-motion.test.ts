import { describe, expect, it } from "vitest";
import { BIOMES } from "../../shared/board";
import { applyBiomePose, createMascotRig } from "../../client/src/world/character-motion";

describe("biome-specific mascot animation", () => {
  function pose(rig: ReturnType<typeof createMascotRig>) {
    const values: (number | boolean)[] = [];
    rig.traverse(o => values.push(o.visible, ...o.position.toArray(), o.rotation.x, o.rotation.y, o.rotation.z));
    return JSON.stringify(values);
  }
  it("gives every biome a distinct idle and moving pose", () => {
    const rig = createMascotRig("#7cff4f");
    const idle = new Set<string>(), moving = new Set<string>();
    for (const {id} of BIOMES) {
      applyBiomePose(rig, id, 3.2, {moving:false,stride:0,direction:1}, false);
      idle.add(pose(rig));
      applyBiomePose(rig, id, 3.2, {moving:true,stride:.24,direction:-1}, false);
      const step = pose(rig);
      expect(idle.has(step)).toBe(false);
      moving.add(step);
    }
    expect(idle.size).toBe(6);
    expect(moving.size).toBe(6);
  });
  it("holds a steady reduced-motion pose on every terrain", () => {
    const rig = createMascotRig("#ff4d4d");
    for (const {id} of BIOMES) {
      applyBiomePose(rig, id, 1, {moving:false,stride:0,direction:1}, true);
      const resting = pose(rig);
      applyBiomePose(rig, id, 3, {moving:true,stride:.67,direction:-1}, true);
      expect(pose(rig)).toBe(resting);
    }
  });
});
