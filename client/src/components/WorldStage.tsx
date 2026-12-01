import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../shared/game-events";
import { RENDERER_CONTRACT_VERSION, type ChaosRenderer, type WorldEvent } from "../../../shared/renderer-contract";
import { WorldAdapter } from "../state/world-adapter";
import { Board2D } from "./Board2D";
import { colorHex } from "./common";

export type RendererStatus = { mode: "loading" | "3d" | "2d"; detail: string };

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label} timed out`)), ms))]);
}

/**
 * Hosts Astra's ChaosRenderer behind the frozen contract, or the 2D board if the renderer is
 * missing, fails to mount, or reports a non-recoverable error. The room is never affected.
 */
export function WorldStage({
  snapshot,
  forceFallback,
  quality,
  onStatus,
  onIntentRoll,
  onLog,
}: {
  snapshot: RoomSnapshot;
  forceFallback: boolean;
  quality: "LOW" | "MEDIUM" | "HIGH";
  onStatus: (s: RendererStatus) => void;
  onIntentRoll: () => void;
  onLog: (msg: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const adapter = useRef<WorldAdapter | null>(null);
  const renderer = useRef<ChaosRenderer | null>(null);
  const [status, setStatus] = useState<RendererStatus>({ mode: "loading", detail: "Loading 3D world" });
  const cb = useRef({ onStatus, onIntentRoll, onLog });
  cb.current = { onStatus, onIntentRoll, onLog };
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
    if (!webglAvailable()) {
      fallback("WebGL unavailable");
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
          } else if (e.type === "INTENT_ROLL") cb.current.onIntentRoll();
          else if (e.type === "WORLD_READY" && e.contractVersion !== RENDERER_CONTRACT_VERSION) fallback(`contract mismatch ${e.contractVersion}`);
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
        if (disposed) return;
        adapter.current = new WorldAdapter(r, colorHex, (m) => cb.current.onLog(m));
        adapter.current.apply(snapRef.current);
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
    if (status.mode === "3d") adapter.current?.apply(snapshot);
  }, [snapshot, status.mode]);

  useEffect(() => {
    if (status.mode !== "3d" || !host.current) return;
    const el = host.current;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      try {
        renderer.current?.resize(r.width, r.height, window.devicePixelRatio || 1);
      } catch (e) {
        cb.current.onLog(`resize threw ${(e as Error).message}`);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [status.mode]);

  return (
    <>
      <div ref={host} className="stage-3d" style={{ display: status.mode === "2d" ? "none" : "block" }} />
      {status.mode === "2d" && <Board2D snapshot={snapshot} reason={status.detail} />}
      {status.mode === "loading" && <div className="die-overlay muted">Loading world…</div>}
    </>
  );
}
