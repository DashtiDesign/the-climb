import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

import { movingScenery } from "./environment-motion";
import type { BiomeId, WorldBoard } from "../../../shared/renderer-contract";

const tau = Math.PI * 2;
// Bake the stationary diorama into one vertex-coloured mesh for TV GPUs.
class Scenery {
  parts: T.BufferGeometry[] = [];
  add(
    geometry: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    for (const key of Object.keys(g.attributes))
      if (key !== "position" && key !== "normal") g.deleteAttribute(key);
    g.scale(sx, sy, sz).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const rgb = new T.Color(color);
    // A little baked variation breaks up broad matte surfaces without texture downloads.
    const normal = g.attributes.normal;
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < normal.count; i++) {
      const shade = 0.88 + 0.12 * Math.max(0, normal.getY(i));
      colors[i * 3] = rgb.r * shade;
      colors[i * 3 + 1] = rgb.g * shade;
      colors[i * 3 + 2] = rgb.b * shade;
    }
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    this.parts.push(g);
  }
  oval(c: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    this.add(new T.SphereGeometry(1, 12, 8), c, x, y, z, sx, sy, sz);
  }
  box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    this.add(new RoundedBoxGeometry(w, h, d, 1, Math.min(0.09, h / 3)), c, x, y, z, 1, 1, 1, 0, yaw);
  }
  post(c: string, x: number, y: number, z: number, top: number, base: number, h: number, sides = 12) {
    this.add(new T.CylinderGeometry(top, base, h, sides), c, x, y, z);
  }
  beam(c: string, a: T.Vector3, b: T.Vector3, r: number) {
    const delta = b.clone().sub(a);
    const geo = new T.CylinderGeometry(r, r, delta.length(), 8);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize()));
    this.add(geo, c, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  finish() {
    const geo = mergeGeometries(this.parts)!;
    this.parts.forEach((g) => g.dispose());
    return new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  }
}

function tree(s: Scenery, x: number, y: number, z: number, size: number, pine = false) {
  s.oval("#80be5e", x + 0.21 * size, y + 0.018, z - 0.14 * size, 0.86 * size, 0.025, 0.49 * size);
  s.post("#956a49", x, y + 0.52 * size, z, 0.13 * size, 0.19 * size, 1.1 * size);
  if (pine) {
    for (let j = 0; j < 3; j++)
      s.post(
        ["#248b72", "#38ad79", "#70c965"][j],
        x,
        y + (1 + j * 0.48) * size,
        z,
        0,
        (0.82 - j * 0.16) * size,
        1.22 * size,
        10,
      );
  } else {
    s.oval("#37ac70", x, y + 1.4 * size, z, 0.8 * size, 0.88 * size, 0.74 * size);
    s.oval("#74c956", x - 0.35 * size, y + 1.7 * size, z, 0.62 * size, 0.69 * size, 0.62 * size);
    s.oval("#ffd961", x + 0.5 * size, y + 1.47 * size, z + 0.43 * size, 0.14 * size, 0.15 * size, 0.14 * size);
  }
}

function windmill(s: Scenery, x: number, y: number, z: number) {
  s.oval("#83bb63", x + 0.4, y + 0.02, z, 0.98, 0.035, 0.84);
  s.post("#ffe4a4", x, y + 0.85, z, 0.61, 0.89, 1.7, 8);
  s.post("#dc6a51", x, y + 2, z, 0.02, 0.91, 0.73, 8);
  s.box("#39636a", x, y + 0.37, z + 0.77, 0.4, 0.74, 0.13);
  for (let i = 0; i < 4; i++) {
    const a = 0.48 + (i * Math.PI) / 2;
    s.add(
      new T.BoxGeometry(0.12, 1.17, 0.09),
      "#9b6342",
      x - Math.sin(a) * 0.57,
      y + 1.7 + Math.cos(a) * 0.57,
      z + 0.84,
      1,
      1,
      1,
      0,
      0,
      a,
    );
    s.add(
      new T.BoxGeometry(0.3, 0.71, 0.065),
      "#fff3c6",
      x - Math.sin(a) * 0.82 + 0.09 * Math.cos(a),
      y + 1.7 + Math.cos(a) * 0.82 + 0.09 * Math.sin(a),
      z + 0.9,
      1,
      1,
      1,
      0,
      0,
      a,
    );
  }
  s.oval("#e6a646", x, y + 1.7, z + 0.97, 0.17, 0.17, 0.1);
}

function bridge(s: Scenery, a: T.Vector3, b: T.Vector3) {
  const v = b.clone().sub(a),
    yaw = Math.atan2(v.x, v.z);
  const side = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  for (let i = 1; i < 18; i++) {
    const t = i / 18,
      p = a.clone().lerp(b, t);
    p.y -= 0.22 + 0.18 * Math.sin(t * Math.PI);
    s.box(i % 3 === 0 ? "#d39056" : "#f2ba75", p.x, p.y, p.z, 1.35, 0.14, (v.length() / 18) * 0.91, yaw);
  }
  for (const sign of [-1, 1]) {
    let last: T.Vector3 | undefined;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4,
        p = a
          .clone()
          .lerp(b, t)
          .addScaledVector(side, sign * 0.72);
      p.y += 0.22 - 0.17 * Math.sin(t * Math.PI);
      s.post("#9e6546", p.x, p.y - 0.2, p.z, 0.065, 0.09, 0.75);
      if (last) s.beam("#fff0bd", last, p, 0.045);
      last = p;
    }
  }
}

function cabin(s: Scenery, x: number, y: number, z: number, snowy: boolean) {
  s.box(snowy ? "#ab7967" : "#f4d6a1", x, y + 0.39, z, 1.3, 0.8, 0.9);
  for (const side of [-1, 1]) {
    s.add(
      new T.BoxGeometry(0.92, 0.14, 1.16),
      snowy ? "#eefbff" : "#eb7560",
      x + side * 0.33,
      y + 0.98,
      z,
      1,
      1,
      1,
      0,
      0,
      -side * 0.52,
    );
  }
  s.box("#754f48", x - 0.23, y + 0.26, z + 0.46, 0.32, 0.52, 0.05);
  s.box("#ffdd88", x + 0.34, y + 0.48, z + 0.46, 0.24, 0.23, 0.05);
}

function palm(s: Scenery, x: number, y: number, z: number) {
  s.post("#ae8250", x, y + 0.85, z, 0.1, 0.19, 1.7);
  for (let j = 0; j < 7; j++) {
    const angle = (j * tau) / 7;
    s.add(
      new T.SphereGeometry(1, 10, 6),
      j % 2 ? "#37b477" : "#208f70",
      x + 0.47 * Math.sin(angle),
      y + 1.64,
      z + 0.47 * Math.cos(angle),
      0.24,
      0.12,
      0.78,
      -0.2,
      angle,
    );
  }
}

function cactus(s: Scenery, x: number, y: number, z: number) {
  s.oval("#468c69", x, y + 0.75, z, 0.23, 0.82, 0.23);
  for (const sign of [-1, 1]) {
    const height = sign === 1 ? 0.66 : 0.86;
    s.oval("#619e70", x + sign * 0.25, y + height, z, 0.26, 0.13, 0.12);
    s.oval("#619e70", x + sign * 0.43, y + height + 0.16, z, 0.12, 0.28, 0.12);
  }
}

function stoneCluster(s: Scenery, x: number, y: number, z: number, tint: string) {
  for (let j = 0; j < 3; j++) {
    const size = 0.32 - j * 0.08;
    s.add(
      new T.DodecahedronGeometry(size),
      tint,
      x + j * 0.32,
      y + size * 0.53,
      z + 0.17 * Math.sin(j * 4),
      1.1,
      1.05,
      0.75,
      j * 0.3,
      j * 1.2,
    );
  }
}

function cloud(s: Scenery, x: number, y: number, z: number, size: number) {
  for (let j = -2; j <= 2; j++) {
    const radius = (0.85 - Math.abs(j) * 0.16) * size;
    s.oval(
      j % 2 ? "#f7f6ff" : "#e6ecff",
      x + j * size * 0.47,
      y - Math.abs(j) * size * 0.12,
      z + Math.cos(j * 2) * 0.18 * size,
      radius,
      radius * 0.7,
      radius * 0.76,
    );
  }
}

function pavilion(s: Scenery, x: number, y: number, z: number) {
  s.post("#ead5af", x, y + 0.14, z, 1.27, 1.42, 0.28, 8);
  for (const dx of [-0.69, 0.69]) {
    for (const dz of [-0.34, 0.34]) {
      s.post("#fff4db", x + dx, y + 0.94, z + dz, 0.13, 0.15, 1.4, 8);
      s.post("#edbf67", x + dx, y + 1.59, z + dz, 0.2, 0.19, 0.14, 8);
    }
  }
  s.post("#f2bb62", x, y + 1.71, z, 1.14, 1.22, 0.2, 8);
  s.post("#97c4d3", x, y + 2.12, z, 0.22, 1.19, 0.68, 8);
  s.oval("#ffe48b", x, y + 2.57, z, 0.18, 0.23, 0.18);
}

interface Region {
  id: BiomeId;
  center: T.Vector3;
  points: T.Vector3[];
  xRadius: number;
  zRadius: number;
  height: (x: number, z: number) => number;
}

const palettes: Record<BiomeId, string[]> = {
  MEADOWS: ["#6cbd59", "#a4d961", "#e2d48b", "#a57d56"],
  DESERT: ["#e6ae71", "#f7d798", "#c98252", "#a35f49"],
  JUNGLE: ["#397e60", "#70b26a", "#8aa472", "#456e60"],
  SNOW: ["#c1e0eb", "#f4fbff", "#acb7cf", "#7687a3"],
  VOLCANO: ["#5f4a58", "#877077", "#724f59", "#423746"],
  SKY_KINGDOM: ["#a4d9bb", "#cfebba", "#b4a4c4", "#786e97"],
};

function region(id: BiomeId, points: T.Vector3[]): Region {
  const bounds = new T.Box3().setFromPoints(points),
    center = bounds.getCenter(new T.Vector3());
  const xRadius = (bounds.max.x - bounds.min.x) / 2 + 4.6;
  const zRadius = (bounds.max.z - bounds.min.z) / 2 + 5;
  // The terrain meets every pad. Beyond the trodden path each biome has its own relief.
  function landHeight(x: number, z: number) {
    let nearest = Infinity,
      y = center.y,
      weighted = 0,
      weights = 0;
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1],
        b = points[j];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const t = T.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const dist = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      const weight = 1 / Math.pow(0.45 + dist, 3);
      weighted += weight * T.MathUtils.lerp(a.y, b.y, t);
      weights += weight;
      if (dist < nearest) {
        nearest = dist;
        y = T.MathUtils.lerp(a.y, b.y, t);
      }
    }
    const off = T.MathUtils.smoothstep(nearest, 0.8, 4);
    y = T.MathUtils.lerp(y, weighted / weights, off * 0.95);
    const ripple = Math.sin(x * 0.53 + z * 0.22) + Math.cos(z * 0.49 - x * 0.28);
    if (id === "SNOW") {
      // A snowfield rising to a northern crest. The switchbacks are cut into its southern face.
      const ridge = 19.5 - Math.hypot((x - center.x + 2) * 0.75, (z - bounds.min.z) * 0.97);
      return T.MathUtils.lerp(y - 0.24, Math.max(2.7, ridge + ripple * 0.64), off);
    }
    const rise = id === "VOLCANO" ? 1.4 : id === "JUNGLE" ? 1.05 : id === "DESERT" ? 0.78 : 0.5;
    return y - 0.24 + off * (0.33 + ripple * rise);
  }
  function height(x: number, z: number) {
    const h = landHeight(x, z);
    let closest = Infinity,
      baseline = h;
    for (const p of points) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < closest) {
        closest = d;
        baseline = p.y - 0.26;
      }
    }
    return T.MathUtils.lerp(baseline, h, T.MathUtils.smoothstep(closest, 1.38, 2.2));
  }
  return { id, center, points, xRadius, zRadius, height };
}

// An irregular triangulated landform with coloured cliffs and walkable slopes.
function ground(s: Scenery, r: Region) {
  const segments = 112,
    rings = 43;
  const xyz: number[] = [],
    rgb: number[] = [],
    indexes: number[] = [];
  const { center: c, xRadius: w, zRadius: d } = r;
  const colors = palettes[r.id].map((hex) => new T.Color(hex));
  for (let j = 0; j <= rings; j++) {
    const radius = Math.min(j / (rings - 2), 1);
    for (let i = 0; i < segments; i++) {
      const a = (tau * i) / segments,
        edge = 1 + 0.039 * Math.sin(3 * a + c.x) + 0.039 * Math.cos(5 * a - c.z);
      const dx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.72);
      const dz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.72);
      const sx = j === rings ? 0.92 : 1;
      const x = c.x + radius * w * edge * dx * sx,
        z = c.z + radius * d * edge * dz * sx;
      let h = r.height(x, z);
      const rim = T.MathUtils.smoothstep(radius, 0.82, 1);
      h -= rim * (r.id === "SNOW" ? 2.9 : 0.56);
      if (j === rings - 1) h -= 1 + 0.2 * Math.cos(a * 4);
      if (j === rings) h = r.id === "VOLCANO" ? 3.4 : -0.7;
      const tone = 0.44 + 0.17 * Math.sin(x * 0.64 + z * 0.23) + 0.13 * Math.cos(z * 0.54 - x * 0.16);
      const col = colors[0].clone().lerp(colors[1], tone);
      if (rim) col.lerp(colors[2], rim * 0.18);
      if (j >= rings - 1) col.copy(j === rings ? colors[3] : colors[2]);
      xyz.push(x, h, z);
      rgb.push(col.r, col.g, col.b);
      if (j > 0) {
        const p = j * segments + i,
          q = j * segments + ((i + 1) % segments);
        indexes.push(p - segments, q, p, p - segments, q - segments, q);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(indexes);
  g.computeVertexNormals();
  s.parts.push(g.toNonIndexed());
  g.dispose();
}

function mountain(
  s: Scenery,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rock: string,
  cap: string,
  seed: number,
) {
  // Broken triangular faces, with a jagged snowline following the same ridges.
  const n = 11;
  const outer = [],
    middle = [],
    upper = [];
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n;
    const radius = w * (0.87 + 0.15 * Math.sin(i * 23 + seed));
    const dx = Math.cos(a) * radius,
      dz = Math.sin(a) * radius * 0.83;
    outer.push([x + dx, y, z + dz]);
    const f = 0.52 + 0.11 * Math.sin(i * 7 + seed);
    middle.push([x + dx * (1 - f) + 0.32, y + h * f, z + dz * (1 - f)]);
    upper.push([x + dx * 0.17 + 0.62, y + h * 0.84, z + dz * 0.17]);
  }
  const apex = [x + 0.75, y + h, z - 0.24];
  function triangles(coords: number[][], color: string) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(coords.flat(), 3));
    g.computeVertexNormals();
    s.add(g, color, 0, 0, 0);
  }
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    triangles([outer[i], middle[i], outer[k], outer[k], middle[i], middle[k]], rock);
    triangles([middle[i], upper[i], middle[k], middle[k], upper[i], upper[k], upper[i], apex, upper[k]], cap);
  }
}

function ribbon(s: Scenery, points: T.Vector3[], width: number, color: string) {
  const xyz: number[] = [];
  const sides = points.map((p, i) => {
    const previous = points[Math.max(0, i - 1)],
      next = points[Math.min(points.length - 1, i + 1)];
    return new T.Vector3(next.z - previous.z, 0, previous.x - next.x).normalize().multiplyScalar(width / 2);
  });
  for (let i = 1; i < points.length; i++) {
    for (const [index, sign] of [
      [i - 1, 1],
      [i - 1, -1],
      [i, 1],
      [i - 1, -1],
      [i, -1],
      [i, 1],
    ] as const) {
      const p = points[index],
        side = sides[index];
      xyz.push(p.x + side.x * sign, p.y, p.z + side.z * sign);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.computeVertexNormals();
  s.add(g, color, 0, 0, 0);
}

function mesa(s: Scenery, x: number, y: number, z: number, w: number, h: number) {
  let yy = y;
  for (const [fraction, scale, color] of [
    [0.36, 1, "#bb7653"],
    [0.24, 0.89, "#da9869"],
    [0.12, 0.83, "#f5bc7f"],
    [0.21, 0.79, "#c2815e"],
    [0.07, 0.84, "#edb880"],
  ] as const) {
    const height = h * fraction;
    s.add(
      new T.CylinderGeometry(w * scale * 0.94, w * scale, height, 7),
      color,
      x,
      yy + height / 2,
      z,
      1.18,
      1,
      0.72,
      0,
      x * 0.19,
    );
    yy += height;
  }
}

function lavaCrater(s: Scenery, x: number, y: number, z: number, w: number, h: number) {
  s.post("#4d4253", x, y + h * 0.29, z, w * 0.68, w * 1.24, h * 0.58, 14);
  s.post("#624b58", x, y + h * 0.77, z, w * 0.49, w * 0.68, h * 0.43, 14);
  s.post("#e97439", x, y + h, z, w * 0.47, w * 0.47, 0.18, 14);
  s.oval("#ffd569", x - 0.18, y + h + 0.1, z, w * 0.29, 0.12, w * 0.3);
  const points = [
    new T.Vector3(x + 0.22, y + h + 0.05, z + w * 0.43),
    new T.Vector3(x + 0.48, y + h * 0.7, z + w * 0.68),
    new T.Vector3(x - 0.14, y + h * 0.44, z + w * 0.82),
    new T.Vector3(x + 0.43, y + h * 0.14, z + w * 1.13),
  ];
  ribbon(s, points, 0.48, "#ff8d43");
  for (let i = 0; i < 3; i++) {
    if (w < 3) continue;
    s.oval(
      ["#847386", "#aa8c9a", "#c6acba"][i],
      x + i * 0.48,
      y + h + i * 1.05 + 1.0,
      z - 0.15 * i,
      0.49 + i * 0.29,
      0.56 + i * 0.24,
      0.48 + i * 0.3,
    );
  }
}

function naturalHeight(r: Region, x: number, z: number) {
  const dx = x - r.center.x,
    dz = z - r.center.z;
  const broad = Math.sin(dx * 0.121 + dz * 0.051) + Math.cos(dz * 0.13 - dx * 0.044);
  const detail = Math.cos(dx * 0.32 + dz * 0.16) * 0.38 + Math.sin(dz * 0.39 - dx * 0.12) * 0.26;
  switch (r.id) {
    case "MEADOWS":
      return 1.3 + broad * 1.13 + detail * 0.4;
    case "DESERT":
      return 2.1 + Math.cos(dx * 0.19 + Math.sin(dz * 0.11)) * 1.74 + broad * 0.78 + detail * 0.23;
    case "JUNGLE":
      return 2.45 + broad * 1.25 + detail * 0.75;
    case "SNOW":
      return Math.max(1, 4.7 - dz * 0.19 + broad * 2.45 + Math.max(0, -dz) * 0.07 + detail * 0.94);
    case "VOLCANO":
      return 9.1 + broad * 1.34 + detail * 1.65;
    default:
      return 0;
  }
}

/** The outer landscape continues the play surface all the way to the foggy horizon.
 * Its inner ring shares the same contour, elevation and normals as the board terrain. */
function countryside(s: Scenery, r: Region) {
  const segments = 76,
    rings = 30,
    xyz: number[] = [],
    rgb: number[] = [],
    idx: number[] = [];
  const cols = palettes[r.id].map((c) => new T.Color(c));
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const radius = 0.997 + Math.pow(t, 1.34) * 8;
    for (let i = 0; i < segments; i++) {
      const a = (i * tau) / segments,
        edge = 1 + 0.039 * Math.sin(3 * a + r.center.x) + 0.039 * Math.cos(5 * a - r.center.z);
      const dx = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.72) * r.xRadius * edge;
      const dz = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.72) * r.zRadius * edge;
      const x = r.center.x + dx * radius,
        z = r.center.z + dz * radius;
      const near = r.height(r.center.x + dx, r.center.z + dz) - (r.id === "SNOW" ? 2.9 : 0.56);
      const blend = T.MathUtils.smoothstep(radius, 0.997, 1.95);
      const y = T.MathUtils.lerp(near, naturalHeight(r, x, z), blend);
      const noise = 0.45 + 0.16 * Math.sin(0.49 * x + 0.17 * z) + 0.14 * Math.cos(z * 0.47 - x * 0.18);
      const color = cols[0].clone().lerp(cols[1], noise);
      color.lerp(cols[2], Math.max(0, 1 - (radius - 1) * 1.5) * 0.18);
      if (r.id === "SNOW") color.lerp(cols[2], Math.max(0, Math.sin(x * 0.35 - z * 0.3)) * 0.24);
      xyz.push(x, y, z);
      rgb.push(color.r, color.g, color.b);
      if (j) {
        const p = j * segments + i,
          q = j * segments + ((i + 1) % segments);
        idx.push(p - segments, q, p, p - segments, q - segments, q);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  s.parts.push(g.toNonIndexed());
  g.dispose();

  // Scatter foreground details and clusters throughout the surrounding plain.
  for (let i = 0; i < 156; i++) {
    const a = i * 2.399963,
      rad = 1.88 + Math.sqrt((i + 0.5) / 156) * 3.8;
    const xx = r.center.x + Math.cos(a) * r.xRadius * rad,
      zz = r.center.z + Math.sin(a) * r.zRadius * rad;
    const yy = naturalHeight(r, xx, zz);
    if (r.id === "MEADOWS") {
      if (i % 4 === 0) tree(s, xx, yy, zz, 1.1 + (i % 3) * 0.34);
      else if (i % 9 === 0) cabin(s, xx, yy, zz, false);
      else if (i % 2 === 0) stoneCluster(s, xx, yy, zz, "#9cab71");
    } else if (r.id === "DESERT") {
      if (i % 3 === 0) cactus(s, xx, yy, zz);
      else if (i % 9 === 1) mesa(s, xx, yy - 0.5, zz, 1.6 + (i % 4) * 0.55, 2 + (i % 4) * 1.2);
      else if (i % 2 === 0) stoneCluster(s, xx, yy, zz, "#c7946b");
    } else if (r.id === "JUNGLE") {
      if (i % 3 === 0) jungleTree(s, xx, yy, zz, 1.5 + (i % 3) * 0.34);
      else if (i % 2 === 0) palm(s, xx, yy, zz);
    } else if (r.id === "SNOW") {
      if (i % 9 === 0) mountain(s, xx, yy - 0.5, zz, 2.2 + (i % 4), 2.5 + (i % 5), "#94a2bd", "#ebf6fa", i);
      else if (i % 7 === 0) stoneCluster(s, xx, yy, zz, "#9eafc0");
      else if (i % 2 === 0) {
        const sz = 1 + (i % 3) * 0.29;
        tree(s, xx, yy, zz, sz, true);
        s.post("#e9f5fa", xx, yy + sz * 2.24, zz, 0, 0.42 * sz, 0.82 * sz, 8);
      }
    } else if (r.id === "VOLCANO") {
      if (i % 5 === 0) s.add(new T.ConeGeometry(1, 2.9, 5), "#5c4656", xx, yy + 1, zz, 1.1, 1, 1, 0.14, i);
      else stoneCluster(s, xx, yy, zz, i % 3 ? "#765662" : "#8f615e");
    }
  }
}

function jungleTree(s: Scenery, x: number, y: number, z: number, scale: number) {
  const top = y + 2.6 * scale;
  s.post("#6e674b", x, y + 1.28 * scale, z, 0.18 * scale, 0.34 * scale, 2.6 * scale, 9);
  for (let i = 0; i < 5; i++) {
    const a = (i * tau) / 5 + x * 0.14,
      xx = x + Math.sin(a) * 0.83 * scale,
      zz = z + Math.cos(a) * 0.83 * scale;
    s.beam("#76674c", new T.Vector3(x, top - 0.85 * scale, z), new T.Vector3(xx, top, zz), 0.13 * scale);
    s.oval(i % 2 ? "#4a9a65" : "#337e60", xx, top + 0.1 * scale, zz, 1.1 * scale, 0.57 * scale, 0.99 * scale);
  }
  s.oval("#60aa6a", x, top + 0.55 * scale, z, 1.24 * scale, 0.58 * scale, 1.04 * scale);
  s.oval("#739c60", x + 0.8 * scale, top - 0.58 * scale, z + 0.4 * scale, 0.09, 0.77 * scale, 0.1);
}

function regionLand(r: Region) {
  const s = new Scenery(),
    back = new Scenery();
  const { x, z } = r.center,
    at = r.height;
  const safe = (xx: number, zz: number) => r.points.every((p) => Math.hypot(p.x - xx, p.z - zz) > 2.6);
  const foliage = (
    amount: number,
    margin: number,
    plant: (x: number, y: number, z: number, n: number) => void,
  ) => {
    for (let i = 0; i < amount; i++) {
      const a = i * 2.399963,
        radius = Math.sqrt((i + 0.5) / amount) * margin;
      const xx = x + Math.cos(a) * r.xRadius * radius,
        zz = z + Math.sin(a) * r.zRadius * radius;
      if (safe(xx, zz)) plant(xx, at(xx, zz), zz, i);
    }
  };
  if (r.id !== "SKY_KINGDOM") {
    ground(s, r);
    countryside(back, r);
  }
  switch (r.id) {
    case "MEADOWS": {
      foliage(58, 0.86, (xx, yy, zz, n) => {
        if (n % 4 === 0) tree(s, xx, yy, zz, 0.9 + (n % 3) * 0.22);
        else if (n % 7 === 0) stoneCluster(s, xx, yy, zz, "#bdba94");
        else
          for (let k = 0; k < 5; k++) {
            const px = xx + Math.cos(k * 2.4) * 0.42,
              pz = zz + Math.sin(k * 2.4) * 0.3;
            s.oval("#76b566", px, yy + 0.1, pz, 0.23, 0.1, 0.16);
            s.oval(["#fff4b3", "#ffd1a0", "#ffa1ae"][n % 3], px, yy + 0.24, pz, 0.13, 0.12, 0.13);
          }
      });
      const bank = [
        new T.Vector3(-24, 0, 9),
        new T.Vector3(-21.1, 0, 11.1),
        new T.Vector3(-18.6, 0, 13.1),
        new T.Vector3(-18.3, 0, 15.0),
        new T.Vector3(-16.4, 0, 17.2),
        new T.Vector3(-16, 0, 21.6),
      ];
      bank.forEach((p) => (p.y = at(p.x, p.z) + 0.1));
      ribbon(s, bank, 1.75, "#65cbd4");
      ribbon(s, bank, 0.3, "#b5e8d8");
      const from = r.points[2].clone(),
        to = r.points[3].clone();
      from.y += 0.16;
      to.y += 0.16;
      bridge(s, from, to);
      for (const [dx, dz] of [
        [-8, -3],
        [1, -7],
        [7, 4],
      ]) {
        const xx = x + dx,
          zz = z + dz;
        cabin(s, xx, at(xx, zz), zz, false);
      }
      windmill(s, x - 6, at(x - 6, z - 5), z - 5);
      for (let i = 0; i < 5; i++) {
        const xx = x - 25 + i * 13,
          zz = z - 30 - Math.cos(i) * 4;
        back.oval(i % 2 ? "#80b881" : "#a2cf8d", xx, -3, zz, 12, 8 + (i % 3), 9);
      }
      break;
    }
    case "DESERT":
      foliage(47, 0.87, (xx, yy, zz, n) => {
        if (n % 3 === 0) cactus(s, xx, yy, zz);
        else if (n % 4 === 0) stoneCluster(s, xx, yy, zz, "#cb9165");
        else s.oval(n % 2 ? "#dda45f" : "#bc9e63", xx, yy + 0.15, zz, 0.42, 0.27, 0.38);
      });
      for (const [xx, zz, w, h] of [
        [7, 9, 2.4, 6.1],
        [12, 6.5, 2.2, 7.5],
        [23.3, 18.3, 2, 4.4],
      ])
        mesa(s, xx, at(xx, zz) - 0.4, zz, w, h);
      for (let i = 0; i < 8; i++) {
        const xx = x - 26 + i * 8,
          zz = z - 19 - Math.sin(2 * i) * 3;
        mesa(back, xx, -1, zz, 3.7 + (i % 3), 5 + (i % 4) * 2.1);
      }
      s.oval("#59c7c2", x - 2, at(x - 2, z + 3) + 0.12, z + 3, 1.8, 0.15, 1.1);
      palm(s, x - 4, at(x - 4, z + 3), z + 3);
      break;
    case "JUNGLE":
      foliage(78, 0.89, (xx, yy, zz, n) => {
        if (n % 3 === 0 && zz < z + 1) palm(s, xx, yy, zz);
        else if (n % 4 === 0 && zz < z - 2) jungleTree(s, xx, yy, zz, 0.84 + (n % 3) * 0.15);
        else {
          for (let j = 0; j < 4; j++) {
            const a = (j * tau) / 4;
            s.add(
              new T.SphereGeometry(1, 8, 6),
              n % 3 ? "#449563" : "#659f67",
              xx + Math.sin(a) * 0.35,
              yy + 0.48,
              zz + Math.cos(a) * 0.35,
              0.27,
              0.18,
              0.7,
              -0.45,
              a,
            );
          }
        }
      });
      for (let j = 0; j < 5; j++)
        s.box(
          j % 2 ? "#88946b" : "#a6a576",
          x - 2,
          at(x - 2, z - 6) + 0.45 + j * 0.71,
          z - 6,
          4.1 - j * 0.64,
          0.78,
          3.4 - j * 0.49,
        );

      for (let i = 0; i < 24; i++) {
        const xx = x - 25 + (i % 13) * 3.8,
          zz = z - 22 - Math.floor(i / 13) * 4 - Math.sin(i) * 3;
        jungleTree(back, xx, naturalHeight(r, xx, zz), zz, 1.5 + (i % 3) * 0.37);
        if (i % 2 === 0) palm(back, xx + 0.58, 1.5, zz + 1.7);
      }
      break;
    case "SNOW": {
      // Tall flanking rock spires, a lower cabin and frozen tarn establish the ascent.
      for (const [xx, zz, w, h] of [
        [-23, -15, 4.8, 11],
        [-19, -22, 4.8, 10.8],
        [-7.2, -21.8, 4.2, 10.7],
      ])
        mountain(s, xx, at(xx, zz) - 1.5, zz, w, h, "#8294b0", "#f1fbff", xx + zz);
      foliage(44, 0.82, (xx, yy, zz, n) => {
        if (yy < 12.2 && n % 2 === 0) {
          const sz = 0.79 + (n % 4) * 0.18;
          tree(s, xx, yy, zz, sz, true);
          s.post("#f4fbff", xx, yy + sz * 2.25, zz, 0, 0.43 * sz, 0.87 * sz, 9);
          s.post("#d4e9ec", xx, yy + sz * 1.66, zz, 0.18 * sz, 0.57 * sz, 0.52 * sz, 9);
        } else if (n % 4 === 0) stoneCluster(s, xx, yy, zz, "#a5b8c8");
      });
      cabin(s, -7.4, at(-7.4, -4.5), -4.5, true);
      s.oval("#9dd5e4", -14.1, at(-14.1, -3.9) + 0.1, -3.9, 1.65, 0.12, 0.7);
      for (let i = 0; i < 9; i++) {
        const xx = x - 35 + i * 8.7,
          zz = z - 19 - Math.abs(Math.sin(i)) * 6;
        mountain(back, xx, 1, zz, 8.4 + (i % 3) * 1.7, 13 + ((i * 7) % 9), "#8296b3", "#e4f1fa", i * 7);
      }
      break;
    }
    case "VOLCANO": {
      lavaCrater(s, x - 6, at(x - 6, z - 10.7) - 1.0, z - 10.7, 2.25, 5.5);
      const lava = [
        [-21.3, -27],
        [-18.4, -29],
        [-16.8, -27],
        [-13.4, -28.3],
        [-11.1, -26.4],
      ].map(([xx, zz]) => new T.Vector3(xx, at(xx, zz) + 0.19, zz));
      ribbon(s, lava, 1.55, "#ff8346");
      ribbon(s, lava, 0.39, "#ffcf66");
      foliage(39, 0.86, (xx, yy, zz, n) => {
        if (n % 4 === 0)
          s.add(
            new T.ConeGeometry(0.57, 1.7 + (n % 3) * 0.5, 5),
            "#463d52",
            xx,
            yy + 0.65,
            zz,
            1,
            1,
            1,
            0.13,
            n * 0.2,
          );
        else stoneCluster(s, xx, yy, zz, n % 3 ? "#6b535c" : "#b46151");
      });
      for (let i = 0; i < 5; i++) {
        const xx = x - 24 + i * 12,
          zz = z - 26 - Math.cos(i) * 5;
        lavaCrater(back, xx, naturalHeight(r, xx, zz) - 1, zz, 4.7 + (i % 3), 6 + (i % 3) * 2.5);
      }
      const flow = [];
      for (let j = 0; j < 40; j++) {
        const xx = x - 48 + j * 2.7,
          zz = z + 20 + 4 * Math.sin(j * 0.42);
        flow.push(new T.Vector3(xx, naturalHeight(r, xx, zz) + 0.22, zz));
      }
      ribbon(back, flow, 2.4, "#f07842");
      ribbon(back, flow, 0.72, "#ffbd59");
      break;
    }
    case "SKY_KINGDOM": {
      r.points.forEach((p, i) => {
        const end = i === r.points.length - 1;
        const w = end ? 4.5 : i % 3 === 0 ? 2.9 : 1.8;
        s.post("#a196ba", p.x, p.y - 1.69, p.z, w * 0.84, w * 0.3, 2.0, 9);
        s.post("#e2c585", p.x, p.y - 0.59, p.z, w, w * 0.83, 0.34, 12);
        s.post("#bbdfb5", p.x, p.y - 0.3, p.z, w * 0.98, w, 0.25, 16);
        if (i === 1 || i === 4) {
          pavilion(s, p.x + 0.8, p.y - 0.2, p.z - 1.22);
        }
        if (end) {
          for (const dx of [-1.52, 1.52]) {
            s.post("#fff1cd", p.x + dx, p.y + 1.36, p.z - 0.64, 0.24, 0.31, 2.7, 8);
            s.post("#e9b950", p.x + dx, p.y + 2.65, p.z - 0.64, 0.41, 0.37, 0.24, 8);
          }
          s.add(new T.TorusGeometry(1.53, 0.21, 12, 40, Math.PI), "#ffce64", p.x, p.y + 2.65, p.z - 0.64);
          s.add(new T.OctahedronGeometry(0.44), "#fff1b1", p.x, p.y + 4.35, p.z - 0.63);
        }
        cloud(s, p.x - 1.3, p.y - 1.7, p.z + 0.68, 0.86);
      });
      for (let i = 0; i < 12; i++) {
        const xx = x - 28 + (i % 6) * 10.3,
          zz = z - 15 - Math.floor(i / 6) * 10;
        cloud(back, xx, 17.3 + (i % 4) * 1.5, zz, 3.6);
        if (i % 3 === 0) {
          back.post("#aaa1bf", xx, 20.1, zz, 2.4, 0.88, 3, 8);
          pavilion(back, xx, 21.7, zz);
        }
      }
      break;
    }
  }
  const land = s.finish(),
    backdrop = back.finish();
  const motion = movingScenery(r.id, r.points, r.height);
  land.add(motion.group);
  land.castShadow = land.receiveShadow = true;
  backdrop.visible = false;
  return { land, backdrop, motion };
}

export function landscape(board: WorldBoard, stops: T.Vector3[]) {
  const group = new T.Group();
  const trails = new Map<BiomeId, Scenery>();
  const regions = new Map<BiomeId, ReturnType<typeof regionLand>>();
  const groups = new Map<BiomeId, T.Vector3[]>();
  board.positions.forEach((p, i) => {
    const existing = groups.get(p.biome);
    if (existing) existing.push(stops[i]);
    else groups.set(p.biome, [stops[i]]);
  });
  for (const [id, pts] of groups) {
    const geo = regionLand(region(id, pts));
    regions.set(id, geo);
    group.add(geo.land, geo.backdrop);
    trails.set(id, new Scenery());
  }
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1],
      b = stops[i],
      biome = board.positions[i].biome;
    const routes = trails.get(biome)!;
    if (biome === "SKY_KINGDOM") {
      const v = b.clone().sub(a),
        yaw = Math.atan2(v.x, v.z);
      for (let j = 1; j < 8; j++) {
        const p = a.clone().lerp(b, j / 8);
        p.y += Math.sin((j * Math.PI) / 8) * 0.13;
        routes.box(
          j % 3 ? "#f1dfb4" : "#ead19b",
          p.x,
          p.y - 0.17,
          p.z,
          1.45,
          0.23,
          (v.length() / 8) * 1.08,
          yaw,
        );
      }
      for (const sign of [-1, 1]) {
        const side = new T.Vector3(Math.cos(yaw) * sign * 0.8, 0, -Math.sin(yaw) * sign * 0.8);
        const start = a.clone().lerp(b, 0.2).add(side),
          end = a.clone().lerp(b, 0.8).add(side);
        for (const p of [start, end]) {
          routes.post("#efcd83", p.x, p.y + 0.15, p.z, 0.085, 0.11, 0.79, 8);
          routes.oval("#ffe7a2", p.x, p.y + 0.57, p.z, 0.13, 0.14, 0.13);
        }
        start.y += 0.33;
        end.y += 0.33;
        routes.beam("#e2bd71", start, end, 0.043);
      }
    } else if (board.positions[i - 1].biome !== biome || (biome === "JUNGLE" && i === 20)) bridge(routes, a, b);
    else {
      const color = {
        MEADOWS: "#ebdba8",
        DESERT: "#edd2a4",
        JUNGLE: "#d0bb85",
        SNOW: "#c2dce9",
        VOLCANO: "#ae9290",
      }[biome];
      const aa = a.clone(),
        bb = b.clone();
      aa.y -= 0.09;
      bb.y -= 0.09;
      ribbon(routes, [aa, bb], 1.07, color);
    }
  }
  for (const [id, trail] of trails) if (trail.parts.length) regions.get(id)!.land.add(trail.finish());
  return { group, regions };
}

export function sea() {
  const mat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 seaPos;
      void main(){vec4 w=modelMatrix*vec4(position,1.);seaPos=w.xz; gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec2 seaPos;uniform float time;
      void main(){vec2 p=seaPos;float swell=sin(p.x*.38+p.y*.19+time*.55)*.5+.5;
      float crest=sin(p.y*4.2+sin(p.x*1.6+time*.48)*.85+time*.8);
      float glint=smoothstep(.94,.999,crest)*smoothstep(.68,.98,sin(p.x*2.1+p.y*.4+time*.3));
      vec3 col=mix(vec3(.025,.43,.70),vec3(.16,.80,.80),swell*.25+smoothstep(-20.,12.,p.y)*.67);
      float ripple=sin(p.y*18.+sin(p.x*2.1+time*.25)*1.4+time*.9);
      float shimmer=smoothstep(.95,1.,ripple)*smoothstep(.66,.99,sin(p.x*7.4+p.y*.8+time*.25));
      col=mix(col,vec3(.72,.95,.91),glint*.36+shimmer*.10);
      col=mix(col,vec3(.60,.86,.91),smoothstep(20.,60.,-p.y));
      gl_FragColor=vec4(col,1.);}`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(260, 260), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
