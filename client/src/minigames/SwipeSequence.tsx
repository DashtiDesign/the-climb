import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, type MiniGameProps } from "./types";

type Dir = "UP" | "DOWN" | "LEFT" | "RIGHT";
const DIRS: Dir[] = ["UP", "DOWN", "LEFT", "RIGHT"];
const GLYPH: Record<Dir, string> = { UP: "↑", DOWN: "↓", LEFT: "←", RIGHT: "→" };

export default function SwipeSequence({ config, onProgress, onDone }: MiniGameProps) {
  const length = num(config, "length", 5);
  const showMs = num(config, "showMs", 750);
  const [seq] = useState<Dir[]>(() => {
    const s: Dir[] = [];
    for (let i = 0; i < length; i++) {
      let d = DIRS[rand(4)];
      while (i > 0 && d === s[i - 1] && Math.random() < 0.6) d = DIRS[rand(4)];
      s.push(d);
    }
    return s;
  });
  const [showIdx, setShowIdx] = useState(0); // index being shown; >= length means input phase
  const [blank, setBlank] = useState(false);
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState<Dir | null>(null);
  const startPt = useRef<{ x: number; y: number } | null>(null);
  const over = useRef(false);

  useEffect(() => {
    if (showIdx >= length) return;
    const t1 = setTimeout(() => setBlank(true), showMs * 0.75);
    const t2 = setTimeout(() => { setBlank(false); setShowIdx((i) => i + 1); }, showMs);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [showIdx, length, showMs]);

  const input = (d: Dir) => {
    if (showIdx < length || over.current) return;
    sfx.tap();
    setFlash(d);
    setTimeout(() => setFlash(null), 150);
    if (seq[pos] !== d) {
      over.current = true;
      onDone("FAILURE", `wrong at ${pos + 1}`);
      return;
    }
    const n = pos + 1;
    setPos(n);
    onProgress(`${n} / ${length}`);
    if (n >= length) { over.current = true; onDone("SUCCESS"); }
  };

  const onDown = (e: React.PointerEvent) => { startPt.current = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: React.PointerEvent) => {
    const s = startPt.current;
    startPt.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
    input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "RIGHT" : "LEFT") : dy > 0 ? "DOWN" : "UP");
  };

  if (showIdx < length)
    return (
      <div className="mg-center col">
        <div className="mg-hint">Memorise {showIdx + 1} of {length}</div>
        <div className="mg-arrow" aria-live="assertive">{blank ? "" : <>{GLYPH[seq[showIdx]]}<small>{seq[showIdx]}</small></>}</div>
      </div>
    );

  return (
    <div className="mg-fill">
      <div className="mg-score">{pos} / {length}</div>
      <div className="mg-swipe" onPointerDown={onDown} onPointerUp={onUp} style={{ touchAction: "none" }}>
        <div className="mg-arrow dim">{flash ? GLYPH[flash] : "Swipe"}</div>
      </div>
      <div className="arrow-pad">
        {DIRS.map((d) => (
          <button key={d} className={`btn arrow-${d.toLowerCase()}`} onClick={() => input(d)} aria-label={d}>{GLYPH[d]}</button>
        ))}
      </div>
    </div>
  );
}
