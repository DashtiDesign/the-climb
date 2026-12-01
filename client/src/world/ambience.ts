import * as T from "three";
import type { BiomeId } from "../../../shared/renderer-contract";

export type Environs = BiomeId | "overview";
interface Look {
  sky: [string, string, string];
  sun: string;
  bounce: string;
  fog: string;
  eye: [number, number, number];
  span: number;
  particle: string;
}
export const looks: Record<Environs, Look> = {
  overview: {
    sky: ["#77c4ed", "#c9eaf2", "#c2e5ed"],
    sun: "#fff1d6",
    bounce: "#a9d4ce",
    fog: "#c1e3e8",
    eye: [14, 78, 82],
    span: 74,
    particle: "",
  },
  MEADOWS: {
    sky: ["#6fbbe4", "#d5f1ee", "#e1f3d9"],
    sun: "#fff0cd",
    bounce: "#abd9bb",
    fog: "#c6e7dd",
    eye: [6, 12, 24],
    span: 16.2,
    particle: "#fff2b1",
  },
  DESERT: {
    sky: ["#e79862", "#ffd1a1", "#ffe6c6"],
    sun: "#ffe2ae",
    bounce: "#e7a37d",
    fog: "#e8b491",
    eye: [6, 10.6, 24],
    span: 16.8,
    particle: "#ffd197",
  },
  JUNGLE: {
    sky: ["#539d9e", "#b1ddbf", "#cde3ad"],
    sun: "#fff1c7",
    bounce: "#72b297",
    fog: "#90bea8",
    eye: [6, 12, 23],
    span: 16.4,
    particle: "#edff91",
  },
  SNOW: {
    sky: ["#639acb", "#cee5f3", "#edf5fa"],
    sun: "#eaf6ff",
    bounce: "#a5b3d8",
    fog: "#cedfeb",
    eye: [8, 11.8, 25],
    span: 16.8,
    particle: "#ffffff",
  },
  VOLCANO: {
    sky: ["#604468", "#d67d72", "#f4b07c"],
    sun: "#ffc49b",
    bounce: "#985a73",
    fog: "#b5838d",
    eye: [5, 10.9, 25],
    span: 17,
    particle: "#ffb44d",
  },
  SKY_KINGDOM: {
    sky: ["#859edb", "#e8cde9", "#fff0ce"],
    sun: "#fff0c6",
    bounce: "#c5b9db",
    fog: "#e2cbe2",
    eye: [6, 11, 24],
    span: 16.4,
    particle: "#fff0ac",
  },
};

export function skyTexture(id: Environs) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!,
    c = looks[id].sky;
  const fill = ctx.createLinearGradient(0, 0, 0, 512);
  fill.addColorStop(0, c[0]);
  fill.addColorStop(0.56, c[1]);
  fill.addColorStop(1, c[2]);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 768, 512);
  if (id === "DESERT" || id === "VOLCANO" || id === "SKY_KINGDOM") {
    const glow = ctx.createRadialGradient(155, 119, 10, 155, 119, 87);
    glow.addColorStop(0, "rgba(255,236,182,.88)");
    glow.addColorStop(0.22, "rgba(255,230,174,.71)");
    glow.addColorStop(0.24, "rgba(255,220,172,.30)");
    glow.addColorStop(1, "rgba(255,231,200,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(65, 29, 180, 180);
  }
  for (let i = 0; i < 16; i++) {
    const x = ((i * 179 + 34) % 830) - 28,
      y = 27 + ((i * 71) % 204);
    const w = id === "DESERT" || id === "VOLCANO" ? 70 : 39;
    for (let j = -2; j <= 2; j++) {
      const cx = x + j * w * 0.39,
        cy = y + Math.abs(j) * 1.9;
      const radius = w * (0.67 - Math.abs(j) * 0.09);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(radius, 10 + (2 - Math.abs(j)) * 3.6);
      const cloud = ctx.createRadialGradient(0, 0, 0.04, 0, 0, 1);
      const rgb = id === "VOLCANO" ? "110,75,99" : "252,250,243";
      cloud.addColorStop(0, "rgba(" + rgb + ",.34)");
      cloud.addColorStop(0.62, "rgba(" + rgb + ",.18)");
      cloud.addColorStop(1, "rgba(" + rgb + ",0)");
      ctx.fillStyle = cloud;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function makeMotes() {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(new Float32Array(65 * 3), 3));
  const mat = new T.PointsMaterial({
    size: 0.105,
    color: "white",
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const cloud = new T.Points(g, mat);
  cloud.frustumCulled = false;
  return cloud;
}
export function animateMotes(
  cloud: ReturnType<typeof makeMotes>,
  id: Environs,
  focus: T.Vector3,
  t: number,
  reduced: boolean,
) {
  cloud.visible = id !== "overview" && !reduced;
  if (!cloud.visible) return;
  const p = cloud.geometry.getAttribute("position");
  const drift = id === "SNOW" ? -1 : id === "VOLCANO" ? 1 : 0.23;
  for (let i = 0; i < p.count; i++) {
    const x = ((i * 7.421) % 25) - 12.5 + Math.sin(t * 0.2 + i) * 0.65;
    const z = ((i * 11.19) % 20) - 10;
    const y = ((((i * 5.79 + t * drift) % 11) + 11) % 11) - 2;
    p.setXYZ(i, x, y, z);
  }
  p.needsUpdate = true;
  cloud.position.copy(focus);
  cloud.material.color.set(looks[id].particle);
  cloud.material.size = id === "SNOW" ? 0.13 : id === "VOLCANO" ? 0.16 : 0.085;
}
