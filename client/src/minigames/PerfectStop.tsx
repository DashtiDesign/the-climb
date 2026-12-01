import { useEffect, useRef, useState } from "react";
import { num, type MiniGameProps } from "./types";

export default function PerfectStop({ config, onProgress, onDone }: MiniGameProps) {
  const target = num(config, "target", 7);
  const tol = num(config, "tolerance", 0.55);
  const blindAfter = num(config, "blindAfter", 99);
  const start = useRef(performance.now());
  const [elapsed, setElapsed] = useState(0);
  const [stopped, setStopped] = useState<number | null>(null);

  useEffect(() => {
    if (stopped !== null) return;
    const t = setInterval(() => setElapsed((performance.now() - start.current) / 1000), 50);
    return () => clearInterval(t);
  }, [stopped]);

  const stop = () => {
    if (stopped !== null) return;
    const e = (performance.now() - start.current) / 1000;
    setStopped(e);
    const off = Math.abs(e - target);
    onProgress(`Stopped at ${e.toFixed(2)}s`);
    setTimeout(() => onDone(off <= tol ? "SUCCESS" : "FAILURE", `${e.toFixed(2)}s`), 900);
  };

  const blind = stopped === null && elapsed >= blindAfter;
  return (
    <div className="mg-center col">
      <div className="mg-hint">Target {target.toFixed(2)}s · within ±{tol.toFixed(2)}</div>
      <div className="mg-bigclock" aria-live="off">
        {stopped !== null ? stopped.toFixed(2) : blind ? "?.?" : elapsed.toFixed(1)}
      </div>
      {blind && <div className="mg-hint">Clock hidden. Trust your gut.</div>}
      <button className="btn btn-huge" onPointerDown={stop} disabled={stopped !== null}>STOP</button>
      {stopped !== null && <div className="mg-hint">{Math.abs(stopped - target).toFixed(2)}s off</div>}
    </div>
  );
}
