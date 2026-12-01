import * as T from "three";
import type { BiomeId } from "../../../shared/renderer-contract";

type Animator = (time: number) => void;

export function movingScenery(biome: BiomeId, points: T.Vector3[], height: (x: number, z: number) => number) {
  const group = new T.Group(),
    animators: Animator[] = [];
  const sphere = new T.SphereGeometry(1, 10, 7);
  const mats = new Map<string, T.MeshStandardMaterial>();
  function mat(color: string) {
    if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color, roughness: 0.82 }));
    return mats.get(color)!;
  }
  function oval(
    parent: T.Object3D,
    color: string,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) {
    const m = new T.Mesh(sphere, mat(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  }
  const center = new T.Box3().setFromPoints(points).getCenter(new T.Vector3());
  if (biome === "MEADOWS") {
    points.forEach((p, i) => {
      if (i % 2) return;
      const pair = new T.Group();
      const color = i % 4 ? "#ffbe70" : "#eaa9be";
      const left = oval(pair, color, -0.12, 0, 0, 0.16, 0.075, 0.1);
      const right = oval(pair, color, 0.12, 0, 0, 0.16, 0.075, 0.1);
      oval(pair, "#694e58", 0, 0, 0, 0.034, 0.04, 0.13);
      group.add(pair);
      animators.push((t) => {
        const time = t * 0.8 + i;
        pair.position.set(
          p.x + 1.8 * Math.cos(time),
          p.y + 1.12 + 0.3 * Math.sin(time * 1.8),
          p.z + Math.sin(time) * 1.14,
        );
        pair.rotation.y = -time;
        const beat = Math.sin(t * 13 + i) * 0.8;
        left.rotation.z = -beat;
        right.rotation.z = beat;
      });
    });
  }
  if (biome === "DESERT") {
    for (let i = 0; i < 4; i++) {
      const p = points[(i * 2) % points.length],
        scrub = new T.Group();
      group.add(scrub);
      for (let j = 0; j < 4; j++) {
        const br = new T.Mesh(new T.TorusGeometry(0.32, 0.034, 3, 8), mat(j % 2 ? "#c69561" : "#af8157"));
        br.rotation.set(j * 0.67, j * 0.9, j * 0.49);
        scrub.add(br);
      }
      animators.push((t) => {
        const x = p.x - 2.5 + ((t * 0.78 + i) % 6),
          z = p.z + 2.1;
        scrub.position.set(x, height(x, z) + 0.31 + 0.12 * Math.abs(Math.sin(t * 2 + i)), z);
        scrub.rotation.z = -t * 1.4 + i;
      });
    }
  }
  if (biome === "JUNGLE") {
    const x = center.x + 1.7,
      z = center.z - 8.4,
      base = height(x, z) - 0.15;
    const stone = mat("#5c7e67");
    for (let i = 0; i < 3; i++) {
      const shelf = new T.Mesh(new T.CylinderGeometry(1.6 - i * 0.12, 2.1 - i * 0.19, 1.2, 8), stone);
      shelf.position.set(x, base + 0.52 + i * 1.07, z - 0.9);
      shelf.scale.z = 0.72;
      group.add(shelf);
    }
    oval(group, "#51b6b2", x, base + 0.16, z + 0.48, 1.83, 0.11, 1.04);
    for (let i = 0; i < 9; i++) {
      const xx = x - 0.67 + i * 0.17;
      const sheet = new T.Mesh(new T.CylinderGeometry(0.12, 0.13, 3.1, 6), mat(i % 2 ? "#80ded7" : "#5dcbc6"));
      sheet.position.set(xx, base + 1.73, z + 0.15);
      group.add(sheet);
      const streak = oval(group, "#baede1", xx, base + 1, z + 0.29, 0.045, 0.4, 0.052);
      const foam = oval(group, "#b6e9d9", xx, base + 0.23, z + 0.31 + (i % 3) * 0.18, 0.18, 0.14, 0.2);
      animators.push((t) => {
        streak.position.y = base + 0.44 + ((((i * 0.39 + 2.6 - t * 1.7) % 2.6) + 2.6) % 2.6);
        foam.scale.y = 0.13 + 0.045 * Math.sin(t * 3 + i);
      });
    }
  }
  if (biome === "SNOW") {
    // Ribbon markers on the exposed switchbacks catch the mountain wind.
    points.forEach((p, i) => {
      if (i % 3 !== 1) return;
      const post = new T.Mesh(new T.CylinderGeometry(0.042, 0.053, 1.02, 6), mat("#997c70"));
      post.position.set(p.x - 1.32, height(p.x - 1.32, p.z) + 0.5, p.z);
      group.add(post);
      const flag = new T.Mesh(new T.BoxGeometry(0.62, 0.27, 0.045), mat("#ec8464"));
      group.add(flag);
      animators.push((t) => {
        flag.rotation.y = 0.3 + Math.sin(t * 2.2 + i) * 0.13;
        flag.position.set(
          post.position.x + 0.28,
          post.position.y + 0.34 + Math.sin(t * 2.2 + i) * 0.04,
          post.position.z - 0.07,
        );
      });
    });
  }
  if (biome === "VOLCANO") {
    const x = center.x - 6,
      z = center.z - 10.7,
      y = height(x, z) - 1.0 + 5.5;
    const molten = new T.MeshBasicMaterial({ color: "#ffc667" });
    const pool = new T.Mesh(new T.CircleGeometry(1.03, 24), molten);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, y + 0.12, z);
    group.add(pool);
    const lava = points.slice(0, 4);
    for (let j = 0; j < lava.length; j++) {
      const near = lava[j];
      const gem = oval(
        group,
        "#ffb754",
        near.x + 1.9,
        height(near.x + 1.9, near.z) + 0.12,
        near.z,
        0.26,
        0.13,
        0.31,
      );
      animators.push((t) => {
        gem.scale.y = 0.12 + 0.09 * (0.5 + 0.5 * Math.sin(t * 2 + j));
      });
    }
    for (let i = 0; i < 5; i++) {
      const puff = oval(group, "#907482", x, y, z, 1, 1, 1);
      animators.push((t) => {
        const f = (t * 0.12 + i / 5) % 1,
          sz = Math.sin(f * Math.PI) * 0.6 + 0.05;
        puff.position.set(x + f * 1.75, y + 0.36 + f * 4.2, z - 0.2 * f);
        puff.scale.set(sz, sz * 1.21, sz);
      });
    }
    animators.push((t) => {
      molten.color.setHSL(0.1 + 0.024 * Math.sin(t * 1.8), 0.96, 0.68);
    });
  }
  if (biome === "SKY_KINGDOM") {
    for (let i = 0; i < 4; i++) {
      const p = points[(i * 2 + 1) % points.length],
        bank = new T.Group();
      group.add(bank);
      for (let j = -2; j <= 2; j++) {
        const w = 0.92 - Math.abs(j) * 0.18;
        oval(bank, "#f4eaf6", j * 0.59, -Math.abs(j) * 0.12, Math.sin(j) * 0.12, w, w * 0.7, w * 0.82);
      }
      animators.push((t) => {
        bank.position.set(
          p.x + 2.25 + Math.sin(t * 0.22 + i) * 1.75,
          p.y - 1.82 + Math.cos(t * 0.34 + i) * 0.23,
          p.z + 2.6,
        );
      });
    }
  }
  // Static scene creation may see no oval props (e.g. marker poles in the snow).
  if (!group.children.length || biome === "DESERT" || biome === "SNOW") sphere.dispose();
  for (const animate of animators) animate(0);
  return {
    group,
    update(t: number) {
      for (const animate of animators) animate(t);
    },
  };
}
