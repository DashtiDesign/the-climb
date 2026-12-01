import { useEffect, useRef, useState } from "react";
import type { ChaosRenderer, WorldViewModel, WorldCommand } from "../../shared/renderer-contract";
import { PAWN_COLORS } from "../../shared/game-events";
import { BIOMES, STANDARD_BOARD } from "../../shared/board";
import { createChaosRenderer } from "./world";

/** Offline integration fixture. It exercises the same contract as the TV without opening a socket. */
export const WORLD_FIXTURE: WorldViewModel = {
  revision: 0, phase: "LOBBY", activeTeamId: null, winnerId: null, landingTier: null,
  board: STANDARD_BOARD,
  teams: PAWN_COLORS.map((p, i) => ({
    id: "team-" + p.id, name: p.animal, color: p.hex, mascotId: p.id,
    tileIndex: [0, 0, 10, 20, 25, 34, 42, 48][i],
  })),
};

export default function WorldCheck() {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<ChaosRenderer>();
  const model = useRef(WORLD_FIXTURE);
  const [status, setStatus] = useState("Loading board…");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [region, setRegion] = useState("overview");
  useEffect(() => {
    const el = host.current!;
    const r = createChaosRenderer();
    renderer.current = r;
    let alive = true;
    const resize = () => r.resize(el.clientWidth, el.clientHeight, devicePixelRatio);
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    void r.mount(el, { assetBaseUrl: "/assets/world/", quality: "MEDIUM",
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      onEvent: e => {
        if (!alive) return;
        if (e.type === "WORLD_READY") setStatus("Renderer " + e.contractVersion + " ready");
        if (e.type === "WORLD_ERROR" || e.type === "COMMAND_REJECTED") {
          setStatus(e.type === "WORLD_ERROR" ? e.message : e.reason);
          setReady(false);
        }
      },
    }).then(() => { if (alive) { r.setViewModel(model.current); resize(); setReady(true); } })
      .catch((e: Error) => { if (alive) setStatus("3D unavailable: " + e.message); });
    return () => { alive = false; renderer.current = undefined; observer.disconnect(); r.dispose(); };
  }, []);
  function place(index: number, phase: WorldViewModel["phase"]) {
    const r = renderer.current;
    const previous = model.current;
    const id = previous.teams[0].id;
    model.current = { ...previous, revision: previous.revision + 1, phase,
      activeTeamId: phase === "LOBBY" ? null : id,
      teams: previous.teams.map(p => p.id === id ? { ...p, tileIndex: index } : p) };
    r?.setViewModel(model.current);
    r?.setViewModel(previous); // Exercise stale revision rejection.
  }
  function visit(value: string) {
    const r = renderer.current;
    if (!r || busy) return;
    const indexes = STANDARD_BOARD.positions.flatMap((p, i) => p.biome === value ? [i] : []);
    const tileIndex = indexes[Math.floor(indexes.length / 2)] ?? 0;
    setRegion(value);
    place(tileIndex, indexes.length ? "TURN" : "LOBBY");
    const commandId = "view-" + model.current.revision;
    void r.dispatch(indexes.length ? { type: "FOCUS_TILE", tileIndex, commandId } : { type: "RESET_CAMERA", commandId });
    setStatus(indexes.length ? BIOMES.find(b => b.id === value)!.name + " · Tile " + tileIndex : "World overview");
  }
  async function travel(from: number, to: number) {
    const r = renderer.current;
    if (!r) return;
    const move: WorldCommand = { type: "MOVE_PAWN", teamId: model.current.teams[0].id,
      commandId: "move-" + model.current.revision, from, to, durationMs: 1150 };
    const flight = r.dispatch(move);
    place(to, "MOVING");
    await Promise.all([flight, r.dispatch(move)]);
  }
  async function exercise(regionOnly = false) {
    const r = renderer.current;
    if (!r || busy) return;
    setBusy(true);
    try {
      if (regionOnly) {
        const from = model.current.teams[0].tileIndex;
        const next = STANDARD_BOARD.positions[from + 2]?.biome === region ? from + 2 : from - 2;
        await travel(from, next);
        if (renderer.current === r) place(next, "TURN");
        if (renderer.current === r) setStatus(BIOMES.find(b => b.id === region)!.name + " · Tile " + next);
        return;
      }
      setRegion("MEADOWS");
      place(7, "TURN");
      await r.dispatch({ type: "FOCUS_TILE", tileIndex: 7, commandId: "focus-" + model.current.revision });
      await r.dispatch({ type: "ANIMATE_DIE", result: 4, visualSeed: 1, commandId: "die-" + model.current.revision });
      for (const [from, to] of [[7, 11], [11, 8]]) {
        if (r !== renderer.current) return;
        await travel(from, to);
      }
      if (r === renderer.current) setStatus("Crossed into Desert and returned to Meadows · Tile 8");
    } finally { if (r === renderer.current) setBusy(false); }
  }
  return <main className="tv">
    <div className="tv-stage" ref={host} />
    <aside className="side"><div className="card col">
      <h1>Board check</h1><span role="status">{status}</span>
      <label className="field">Explore a biome
        <select disabled={!ready || busy} value={region} onChange={e => visit(e.target.value)}>
          <option value="overview">World overview</option>
          {BIOMES.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}
        </select>
      </label>
      {region !== "overview" && <button className="btn btn-primary" disabled={!ready || busy} onClick={() => exercise(true)}>Walk the trail</button>}
      <button className="btn" disabled={!ready || busy} onClick={() => exercise()}>Test both directions</button>
      <a href="/tv">Open the TV lobby</a>
    </div></aside>
  </main>;
}
