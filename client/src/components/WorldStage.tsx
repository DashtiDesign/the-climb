import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../shared/game-events";
import { RENDERER_CONTRACT_VERSION, type ChaosRenderer, type WorldEvent } from "../../../shared/renderer-contract";
import { WorldAdapter } from "../state/world-adapter";
import { Board2D } from "./Board2D";
import { colorHex } from "./common";

export type RendererStatus = { mode: "loading" | "3d" | "2d"; detail: string };

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label} timed out`)), ms))]);
}

/**
 * Hosts Astra's ChaosRenderer behind its versioned contract, or the 2D board if the renderer is
 * missing, fails to mount, or reports a non-recoverable error. The room is never affected.
 */
export function WorldStage({
  snapshot,
  forceFallback,
  quality,
  onStatus,
  overview = false,
  connected = true,
  onLog,
}: {
  snapshot: RoomSnapshot;
  forceFallback: boolean;
  quality: "LOW" | "MEDIUM" | "HIGH";
  onStatus: (s: RendererStatus) => void;
  overview?: boolean;
  connected?: boolean;
  onLog: (msg: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const adapter = useRef<WorldAdapter | null>(null);
  const renderer = useRef<ChaosRenderer | null>(null);
  const [status, setStatus] = useState<RendererStatus>({ mode: "loading", detail: "Loading 3D world" });
  const cb = useRef({ onStatus, onLog });
  cb.current = { onStatus, onLog };
  const snapRef = useRef(snapshot);
  snapRef.current = snapshot;

  const update = (s: RendererStatus) => {
    setStatus(s);
    cb.current.onStatus(s);
    if (s.mode === "2d") cb.current.onLog(`Renderer fallback: ${s.detail}`);
  };

  useEffect(() => {
    let disposed = false;
    const fallback = (detail: string) => {
      if (disposed) return;
      try {
        renderer.current?.dispose();
      } catch {
        /* ignore */
      }
      renderer.current = null;
      adapter.current = null;
      update({ mode: "2d", detail });
    };
    if (forceFallback) {
      fallback("forced by host");
      return;
    }
    update({ mode: "loading", detail: "Loading 3D world" });
    (async () => {
      try {
        const mod = await import("../world");
        const r = mod.createChaosRenderer();
        if (!r) throw new Error("3D world not installed yet");
        if (disposed) return r.dispose();
        renderer.current = r;
        const onEvent = (e: WorldEvent) => {
          if (e.type === "WORLD_ERROR") {
            cb.current.onLog(`WORLD_ERROR recoverable=${e.recoverable}: ${e.message}`);
            if (!e.recoverable) fallback(`world error: ${e.message}`);
          } else if (e.type === "WORLD_READY" && e.contractVersion !== RENDERER_CONTRACT_VERSION) fallback(`contract mismatch ${e.contractVersion}`);
          else if (e.type === "COMMAND_REJECTED") cb.current.onLog(`Command ${e.commandId} rejected: ${e.reason}`);
        };
        await withTimeout(
          r.mount(host.current!, {
            assetBaseUrl: "/assets/world/",
            reducedMotion: snapRef.current.settings.reducedMotion,
            quality,
            onEvent,
          }),
          10_000,
          "Renderer mount"
        );
        if (disposed || renderer.current !== r) return;
        adapter.current = new WorldAdapter(r, colorHex, (m) => {
          if (m.startsWith("setViewModel:")) fallback(m);
          else cb.current.onLog(m);
        });
        adapter.current.apply(snapRef.current);
        if (renderer.current !== r) return;
        const rect = host.current!.getBoundingClientRect();
        r.resize(rect.width, rect.height, window.devicePixelRatio || 1);
        update({ mode: "3d", detail: "3D world running" });
      } catch (e) {
        fallback((e as Error).message);
      }
    })();
    return () => {
      disposed = true;
      try {
        renderer.current?.dispose();
      } catch {
        /* ignore */
      }
      renderer.current = null;
      adapter.current = null;
    };
  }, [forceFallback, quality]);

  useEffect(() => {
    if (!connected) adapter.current?.resync();
  }, [connected]);

  useEffect(() => {
    if (status.mode === "3d" && connected) adapter.current?.apply(snapshot);
  }, [snapshot, status.mode, connected]);

  const cameraId = useRef(0);
  useEffect(() => {
    if (status.mode !== "3d" || !renderer.current) return;
    const active = snapRef.current.teams.find((p) => p.id === snapRef.current.activeTeamId);
    const commandId = "camera-" + ++cameraId.current;
    void renderer.current.dispatch(overview || !active
      ? { type: "RESET_CAMERA", commandId }
      : { type: "FOCUS_TILE", commandId, tileIndex: active.tileIndex }).catch((e) => cb.current.onLog(e.message));
  }, [overview, status.mode, snapshot.activeTeamId]);

  useEffect(() => {
    if (status.mode !== "3d" || !host.current) return;
    const el = host.current;
    const resize = () => {
      const r = el.getBoundingClientRect();
      try {
        renderer.current?.resize(r.width, r.height, window.devicePixelRatio || 1);
      } catch (e) {
        cb.current.onLog(`resize threw ${(e as Error).message}`);
      }
    };
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", resize);
      return () => window.removeEventListener("resize", resize);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [status.mode]);

  return (
    <>
      <div ref={host} className="stage-3d" style={{ display: status.mode === "2d" ? "none" : "block" }} />
      {status.mode === "2d" && <Board2D snapshot={snapshot} reason={status.detail} connected={connected} />}
      {status.mode === "loading" && <div className="die-overlay muted">Loading world…</div>}
    </>
  );
}
