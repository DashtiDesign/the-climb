import * as T from "three";
import {
  RENDERER_CONTRACT_VERSION,
  type ChaosRenderer,
  type BiomeId,
  type WorldViewModel,
  type WorldCommand,
} from "../../../shared/renderer-contract";
import { landscape, sea } from "./islands";
import { animateMotes, looks, makeMotes, skyTexture, type Environs } from "./ambience";
import { createMascotRig, applyBiomePose } from "./character-motion";

/** How far the in-game camera sits from the active team, relative to each biome's base framing. */
const FOLLOW_ZOOM = 1.5;

type MountOptions = Parameters<ChaosRenderer["mount"]>[1];
type Tier = WorldViewModel["board"]["tiles"][number];
const palette = { START: "#279bd5", GREEN: "#36af79", YELLOW: "#dfac25", RED: "#ef655d", FINISH: "#f5ad32" };
const tau = Math.PI * 2;

function painted(draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  draw(ctx);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function tileFace(tier: Tier, index: number) {
  return painted((c) => {
    c.fillStyle = palette[tier];
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = "#fff3ce";
    c.lineWidth = 5;
    c.beginPath();
    c.arc(64, 64, 57, 0, tau);
    c.stroke();
    c.fillStyle = "#fff8de";
    c.font = "900 55px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(tier === "START" ? "⚑" : tier === "FINISH" ? "♛" : String(index), 64, 61);
    c.beginPath();
    if (tier === "RED") {
      c.moveTo(64, 89);
      c.lineTo(71, 101);
      c.lineTo(57, 101);
      c.closePath();
    } else if (tier === "YELLOW") c.rect(58, 90, 12, 12);
    else c.arc(64, 96, 5, 0, tau);
    c.fill();
  });
}

function dieFace(n: number) {
  return painted((c) => {
    c.fillStyle = "#fff4d5";
    c.fillRect(0, 0, 128, 128);
    c.strokeStyle = "#e8bd78";
    c.lineWidth = 8;
    c.strokeRect(1, 1, 126, 126);
    const pips: number[][] = [];
    if (n % 2) pips.push([64, 64]);
    if (n >= 2) pips.push([33, 33], [95, 95]);
    if (n >= 4) pips.push([95, 33], [33, 95]);
    if (n === 6) pips.push([33, 64], [95, 64]);
    c.fillStyle = n === 1 ? "#ef5c53" : "#254856";
    for (const [x, y] of pips) {
      c.beginPath();
      c.arc(x, y, n === 1 ? 17 : 10, 0, tau);
      c.fill();
    }
  });
}

function release(root: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>();
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      geometries.add(o.geometry);
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) materials.add(mat);
    }
  });
  for (const g of geometries) g.dispose();
  for (const mat of materials) {
    if ("map" in mat && mat.map instanceof T.Texture) mat.map.dispose();
    mat.dispose();
  }
}

type Flight = { command: Extract<WorldCommand, { type: "MOVE_PAWN" }>; start: number; done: () => void };
type Timed = { start: number; done: () => void };
export function createChaosRenderer(): ChaosRenderer {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-20, 20, 12, -12, 0.1, 360);
  const followCamera = new T.PerspectiveCamera(43, 1, 0.1, 210);
  const ray = new T.Raycaster();
  let lastCameraTile = -1;
  const clearEye = new T.Vector3();
  const focus = new T.Vector3(0, 1, -1),
    desired = focus.clone();
  let stops: T.Vector3[] = [];
  let terrain: ReturnType<typeof landscape> | undefined;
  let overview = false;
  const textures = new Map<Environs, T.Texture>();
  let regionId: Environs | null = null;
  const eye = new T.Vector3(...looks.overview.eye),
    targetEye = new T.Vector3();
  const motes = makeMotes();
  const hemi = new T.HemisphereLight("#fff5df", "#a4d6d6", 1.65);
  const sun = new T.DirectionalLight("#fff2ce", 2.05);
  const haze = new T.Fog("#b9d9d9", 65, 160);
  let span = 70;
  let clock = 0;
  let firstView = true;
  const center = new T.Vector3();
  let boardSpan = 28;
  const pieces = new Map<string, T.Group>();

  const floor = new T.Group();
  floor.name = "route-pads";
  let gl: T.WebGLRenderer | undefined, opts: MountOptions, model: WorldViewModel | undefined;
  let ocean: ReturnType<typeof sea>, die: T.Mesh, halo: T.Mesh, burst: T.Group;
  let flight: Flight | undefined, roll: (Timed & { result: number; seed: number }) | undefined;
  let effect: (Timed & { win: boolean }) | undefined;
  let motion = false,
    width = 1,
    height = 1,
    frame = 0,
    last = 0,
    boardKey = "",
    disposed = false;
  const issued = new Set<string>();
  const stop = (i: number) => stops[Math.max(0, Math.min(i, stops.length - 1))];
  function positions(id: string, index: number) {
    const pos = stop(index).clone(),
      peers = model?.teams.filter((p) => p.tileIndex === index) ?? [];
    const rank = peers.findIndex((p) => p.id === id);
    if (peers.length > 1 && rank >= 0) {
      const cols = Math.min(4, peers.length);
      const row = Math.floor(rank / cols);
      const width = Math.min(cols, peers.length - row * cols);
      pos.x += ((rank % cols) - (width - 1) / 2) * (peers.length > 2 ? 0.74 : 1.1);
      if (peers.length > cols) pos.z += (0.5 - row) * 1.25;
    }
    pos.y += 0.075;
    return pos;
  }
  function syncPawnPositions() {
    for (const p of model?.teams ?? []) {
      if (flight?.command.teamId !== p.id) pieces.get(p.id)?.position.copy(positions(p.id, p.tileIndex));
    }
  }
  function syncBoard(m: WorldViewModel) {
    const key = JSON.stringify(m.board);
    if (key === boardKey) return;
    if (
      m.board.positions.length !== m.board.tileCount ||
      m.board.tiles.length !== m.board.tileCount ||
      m.board.finishIndex !== m.board.tileCount - 1 ||
      m.board.tileCount < 2
    )
      throw new Error("Inconsistent board layout");
    boardKey = key;
    stops = m.board.positions.map((p) => new T.Vector3(p.x, p.y, p.z));
    const bounds = new T.Box3().setFromPoints(stops);
    bounds.getCenter(center);
    boardSpan = Math.max(24, (bounds.max.z - bounds.min.z + bounds.max.y - bounds.min.y) * 0.75 + 9);
    if (terrain) {
      scene.remove(terrain.group);
      release(terrain.group);
    }
    terrain = landscape(m.board, stops);
    scene.add(terrain.group);
    regionId = null;
    if (gl) gl.shadowMap.needsUpdate = true;
    release(floor);
    floor.clear();
    const rim = new T.CylinderGeometry(1.2, 1.26, 0.26, 40),
      stone = new T.MeshStandardMaterial({ color: "#fff2c7" });
    for (const [i, tier] of m.board.tiles.entries()) {
      const p = stop(i),
        base = new T.Mesh(rim, stone);
      base.position.copy(p);
      base.position.y -= 0.1;
      const face = new T.Mesh(
        new T.CircleGeometry(1.13, 40),
        new T.MeshStandardMaterial({ map: tileFace(tier, i), roughness: 0.92 }),
      );
      face.rotation.x = -Math.PI / 2;
      face.position.copy(p);
      face.position.y += 0.048;
      base.userData.biome = face.userData.biome = m.board.positions[i].biome;
      floor.add(base, face);
    }
  }
  function environment(id: Environs) {
    if (regionId === id || !terrain || !gl) return;
    regionId = id;
    lastCameraTile = -1;
    if (!flight) firstView = true;
    const overview = id === "overview";
    const look = looks[id];
    if (!textures.has(id)) textures.set(id, skyTexture(id));
    scene.background = textures.get(id)!;
    haze.color.set(look.fog);
    haze.near = overview ? 90 : 31;
    haze.far = overview ? 240 : 88;
    hemi.color.set(look.sun);
    hemi.groundColor.set(look.bounce);
    sun.color.set(look.sun);
    sun.intensity = id === "VOLCANO" ? 1.7 : 2.15;
    for (const [biome, r] of terrain.regions) {
      r.land.visible = overview || biome === id;
      r.backdrop.visible = biome === id;
    }
    for (const pad of floor.children) pad.visible = overview || pad.userData.biome === id;
    ocean.visible = overview;
    const origin = overview ? center : desired;
    sun.target.position.copy(origin);
    sun.position.copy(origin).add(new T.Vector3(-15, 25, 16));
    gl.shadowMap.needsUpdate = true;
    gl.domElement.dataset.biome = id;
  }
  function cameraDirection(id: BiomeId, tile: number) {
    if (lastCameraTile === tile) return clearEye;
    lastCameraTile = tile;
    const position = stop(tile);
    const r = terrain!.regions.get(id)!;
    const look = looks[id];
    // Choose the nearest unobstructed view down the trail. Static scenery makes
    // this check necessary only once on arriving at a new tile.
    const head = position.clone().add(new T.Vector3(0, 0.43, 0));
    const angle = Math.atan2(look.eye[0], look.eye[2]);
    // Follow view sits back and above the active team so more of the trail and nearby teams
    // stay in frame. Steeper angles are tried first; they also look over trees and hills.
    const distance = FOLLOW_ZOOM * look.span / (2 * Math.tan(T.MathUtils.degToRad(43 / 2)));
    for (const pitch of [0.65, 0.78, 0.52, 0.9]) {
      for (const offset of [0, -0.28, 0.3, -0.59, 0.65, -0.95, 1.2, Math.PI]) {
        clearEye.set(
          Math.sin(angle + offset) * Math.cos(pitch),
          Math.sin(pitch),
          Math.cos(angle + offset) * Math.cos(pitch),
        );
        // Rays point from the camera to the pawn to include front faces of terrain.
        ray.set(head.clone().addScaledVector(clearEye, distance), clearEye.clone().negate());
        ray.far = distance - 0.18;
        if (!ray.intersectObject(r.land, false).length) return clearEye.multiplyScalar(distance);
      }
    }
    return clearEye.set(3, 12, 15).multiplyScalar(FOLLOW_ZOOM);
  }
  function tick(now: number) {
    if (!gl || disposed) return;
    if (opts.quality === "LOW" && now - last < 32) {
      frame = requestAnimationFrame(renderFrame);
      return;
    }
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!motion) {
      clock += dt;
      ocean.material.uniforms.time.value = clock;
    }
    let movingTile: number | null = null,
      stride = 0,
      direction: 1 | -1 = 1,
      heading = 0;
    const movingId = flight?.command.teamId;
    if (flight) {
      const { command: c, start, done } = flight;
      const t = motion || c.durationMs <= 0 ? 1 : T.MathUtils.clamp((now - start) / c.durationMs, 0, 1);
      const ix = T.MathUtils.lerp(c.from, c.to, t),
        frac = ix - Math.floor(ix);
      movingTile = Math.round(ix);
      direction = c.to < c.from ? -1 : 1;
      stride = direction === -1 ? 1 - frac : frac;
      const seg = Math.min(stops.length - 2, Math.floor(ix));
      const a = stops[seg],
        b = stops[seg + 1];
      heading = Math.atan2((b.x - a.x) * direction, (b.z - a.z) * direction);
      const piece = pieces.get(c.teamId);
      if (piece) {
        piece.position.lerpVectors(stop(Math.floor(ix)), stop(Math.ceil(ix)), frac);
        piece.position.y += 0.075;
        desired.copy(piece.position);
      }
      if (t >= 1) {
        flight = undefined;
        syncPawnPositions();
        done();
      }
    }
    const activeId = model?.phase === "GAME_OVER" ? model.winnerId : model?.activeTeamId;
    const active = pieces.get(activeId ?? "");
    const activeTile =
      (activeId === movingId ? movingTile : null) ?? model?.teams.find((p) => p.id === activeId)?.tileIndex;
    const id: Environs =
      overview || model?.phase === "LOBBY" || activeTile == null
        ? "overview"
        : model!.board.positions[activeTile].biome;
    environment(id);
    for (const [index, p] of (model?.teams ?? []).entries()) {
      const piece = pieces.get(p.id)!;
      const moving = !!flight && p.id === movingId;
      const biome = model!.board.positions[moving ? movingTile! : p.tileIndex].biome;
      piece.visible = id === "overview" || id === biome;
      if (piece.visible)
        applyBiomePose(
          piece.children[0] as T.Group,
          biome,
          clock + index * 0.41,
          { moving, stride, direction, heading },
          motion,
        );
    }
    halo.visible = !!active;
    if (active) {
      halo.position.copy(active.position);
      halo.position.y += 0.035;
    }
    if (roll) {
      const elapsed = now - roll.start;
      die.position.copy(active?.position ?? focus);
      die.position.y += 2.35;
      // Material 1..6 is arranged on +X,-X,+Y,-Y,+Z,-Z.
      const angles = [
        [0, 0, Math.PI / 2],
        [0, 0, -Math.PI / 2],
        [0, 0, 0],
        [Math.PI, 0, 0],
        [-Math.PI / 2, 0, 0],
        [Math.PI / 2, 0, 0],
      ][roll.result - 1];
      const tail = motion ? 0 : Math.pow(1 - Math.min(1, elapsed / 450), 2);
      die.rotation.set(
        angles[0] + tail * tau * 2,
        angles[1] + tail * ((roll.seed % 5) + 2),
        angles[2] + tail * tau,
      );
      if (elapsed >= (motion ? 150 : 850)) {
        roll.done();
        roll = undefined;
        die.visible = false;
      }
    }
    if (effect) {
      const t = (now - effect.start) / (effect.win ? 1800 : 850);
      if (t >= 1 || motion) {
        effect.done();
        effect = undefined;
        burst.visible = false;
      } else {
        burst.position.copy(active?.position ?? focus);
        burst.children.forEach((p, i) => {
          const a = i * 2.4;
          p.position.set(
            Math.cos(a) * t * 2,
            0.6 + Math.sin(Math.PI * t) * 1.7 + t * (i % 3) * 0.3,
            Math.sin(a) * t * 2,
          );
          p.rotation.z = t * 5;
          p.scale.setScalar(1 - t * 0.65);
        });
      }
    }
    const wide = id === "overview",
      look = looks[id];
    if (wide) desired.copy(center);
    const blend = motion || firstView ? 1 : 1 - Math.exp(-dt * 4.8);
    firstView = false;
    const aspect = width / height,
      portrait = aspect < 1;
    const targetSpan = wide
      ? Math.max(boardSpan + 3, 70 / (aspect * (portrait ? 0.93 : 0.72)))
      : Math.max(look.span, 18 / (aspect * (portrait ? 0.91 : 0.69)));
    if (wide) targetEye.fromArray(look.eye);
    else targetEye.copy(cameraDirection(id, activeTile!));
    eye.lerp(targetEye, blend);
    focus.lerp(desired, blend);
    span += (targetSpan - span) * blend;
    const offset = portrait ? 0 : 0.165 * span * aspect;
    camera.left = (-span * aspect) / 2 + offset;
    camera.right = (span * aspect) / 2 + offset;
    camera.top = span * 0.5;
    camera.bottom = -span * 0.5;
    camera.updateProjectionMatrix();
    const lens = wide ? camera : followCamera;
    if (!wide) {
      followCamera.aspect = aspect;
      followCamera.setViewOffset(width, height, portrait ? 0 : width * 0.165, -height * 0.13, width, height);
      followCamera.updateProjectionMatrix();
    }
    lens.position.copy(focus).add(eye);
    lens.lookAt(focus);
    if (id !== "overview" && !motion) terrain!.regions.get(id)?.motion.update(clock);
    animateMotes(motes, id, focus, clock, motion);
    gl.render(scene, lens);
    frame = requestAnimationFrame(renderFrame);
  }
  function renderFrame(now: number) {
    try {
      tick(now);
    } catch (error) {
      if (!disposed)
        opts.onEvent({ type: "WORLD_ERROR", recoverable: false, message: (error as Error).message });
    }
  }
  const lost = () =>
    opts.onEvent({ type: "WORLD_ERROR", recoverable: false, message: "Graphics context lost" });
  return {
    async mount(el, options) {
      opts = options;
      motion = opts.reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
      gl = new T.WebGLRenderer({ antialias: opts.quality !== "LOW", powerPreference: "low-power" });
      gl.domElement.style.cssText = "display:block;width:100%;height:100%";
      gl.domElement.setAttribute("role", "img");
      gl.domElement.setAttribute("aria-label", "The Climb, a three-dimensional board through six biomes");
      el.appendChild(gl.domElement);
      gl.domElement.addEventListener("webglcontextlost", lost);
      scene.background = new T.Color("#a6e1eb");
      scene.fog = haze;
      sun.position.set(-12, 24, 14);
      scene.add(hemi, sun, sun.target, motes);
      // The scenery is stationary, so one shadow-map pass lights the whole game.
      if (opts.quality !== "LOW") {
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = T.PCFSoftShadowMap;
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
        sun.castShadow = true;
        sun.shadow.mapSize.set(1024, 1024);
        Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 125 });
        sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.normalBias = 0.045;
      }
      ocean = sea();
      scene.add(ocean, floor);
      die = new T.Mesh(
        new T.BoxGeometry(1.45, 1.45, 1.45),
        [1, 2, 3, 4, 5, 6].map((n) => new T.MeshStandardMaterial({ map: dieFace(n) })),
      );
      halo = new T.Mesh(
        new T.RingGeometry(0.59, 0.72, 32),
        new T.MeshBasicMaterial({ color: "#fff07c", side: T.DoubleSide }),
      );
      halo.name = "active-halo";
      halo.rotation.x = -Math.PI / 2;
      burst = new T.Group();
      const sparkGeo = new T.OctahedronGeometry(0.14);
      for (let i = 0; i < 18; i++) burst.add(new T.Mesh(sparkGeo, new T.MeshBasicMaterial()));
      die.visible = halo.visible = burst.visible = false;
      scene.add(die, halo, burst);
      this.resize(el.clientWidth, el.clientHeight, devicePixelRatio);
      frame = requestAnimationFrame(renderFrame);
      opts.onEvent({
        type: "WORLD_READY",
        contractVersion: RENDERER_CONTRACT_VERSION,
        capabilities: ["six-biome-board", "bidirectional-team-movement", "physical-die-display"],
      });
    },
    setViewModel(m) {
      if (model && m.revision <= model.revision) return;
      if (m.phase === "LOBBY" && model?.phase !== "LOBBY") issued.clear();
      if (model && model.activeTeamId !== m.activeTeamId) firstView = true;
      model = m;
      syncBoard(m);
      for (const [id, piece] of pieces)
        if (!m.teams.some((p) => p.id === id)) {
          scene.remove(piece);
          release(piece);
          pieces.delete(id);
        }
      for (const p of m.teams) {
        let piece = pieces.get(p.id);
        if (piece?.userData.color !== p.color) {
          if (piece) {
            scene.remove(piece);
            release(piece);
          }
          piece = new T.Group();
          piece.name = "team-pawn";
          piece.add(createMascotRig(p.color));
          piece.userData.color = p.color;
          pieces.set(p.id, piece);
          scene.add(piece);
        }
        piece!.scale.setScalar(m.teams.filter((q) => q.tileIndex === p.tileIndex).length > 2 ? 0.69 : 1.39);
      }
      if (flight && m.teams.find((p) => p.id === flight!.command.teamId)?.tileIndex !== flight.command.to) {
        flight.done();
        flight = undefined;
      }
      syncPawnPositions();
      const active = m.teams.find((p) => p.id === (m.phase === "GAME_OVER" ? m.winnerId : m.activeTeamId));
      if (active && !flight && !overview) desired.copy(stop(active.tileIndex));
    },
    async dispatch(c) {
      if (disposed || issued.has(c.commandId)) return;
      issued.add(c.commandId);
      if (c.type === "MOVE_PAWN" && (!stops[c.from] || !stops[c.to] || !pieces.has(c.teamId))) {
        opts.onEvent({ type: "COMMAND_REJECTED", commandId: c.commandId, reason: "Unknown team or tile" });
        return;
      }
      await new Promise<void>((done) => {
        const start = performance.now();
        switch (c.type) {
          case "ANIMATE_DIE":
            roll?.done();
            roll = { start, done, result: c.result, seed: c.visualSeed };
            die.visible = true;
            return;
          case "MOVE_PAWN":
            flight?.done();
            if (c.durationMs <= 0 || motion || c.from === c.to) {
              flight = undefined;
              pieces.get(c.teamId)!.position.copy(positions(c.teamId, c.to));
              if (c.teamId === model?.activeTeamId) {
                desired.copy(stop(c.to));
                firstView = true;
              }
              done();
              return;
            }
            flight = { command: c, start, done };
            return;
          case "PLAY_EFFECT":
            effect?.done();
            effect = { start, done, win: c.effect === "WIN" };
            burst.visible = true;
            burst.children.forEach((p, i) =>
              ((p as T.Mesh).material as T.MeshBasicMaterial).color.set(
                c.effect === "FAILURE" ? "#f77b78" : ["#ffde53", "#fff8d0", "#79edca"][i % 3],
              ),
            );
            return;
          case "FOCUS_TILE":
            overview = false;
            if (stops.length) desired.copy(stop(c.tileIndex));
            break;
          case "RESET_CAMERA":
            overview = true;
            desired.copy(center);
            break;
          case "SET_REDUCED_MOTION":
            motion = c.enabled || matchMedia("(prefers-reduced-motion: reduce)").matches;
            break;
        }
        done();
      });
      if (!disposed) opts.onEvent({ type: "COMMAND_COMPLETE", commandId: c.commandId });
    },
    resize(w, h, dpr) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      gl?.setPixelRatio(Math.min(dpr, opts.quality === "LOW" ? 0.8 : opts.quality === "HIGH" ? 2 : 1.25));
      gl?.setSize(width, height, false);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      roll?.done();
      flight?.done();
      effect?.done();
      scene.traverse((o) => {
        if (o instanceof T.DirectionalLight) o.shadow.dispose();
      });
      gl?.domElement.removeEventListener("webglcontextlost", lost);
      for (const texture of textures.values()) texture.dispose();
      motes.geometry.dispose();
      motes.material.dispose();
      release(scene);
      gl?.dispose();
      gl?.forceContextLoss();
      gl?.domElement.remove();
    },
  };
}
