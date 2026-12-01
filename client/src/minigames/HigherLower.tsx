import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, type MiniGameProps } from "./types";

export default function HigherLower({ config, onProgress, onDone }: MiniGameProps) {
  const streak = num(config, "streak", 5);
  const max = num(config, "max", 20);
  const [cur, setCur] = useState(() => 1 + rand(max));
  const [got, setGot] = useState(0);
  const [reveal, setReveal] = useState<number | null>(null);
  const over = useRef(false);

  const guess = (higher: boolean) => {
    if (over.current || reveal !== null) return;
    sfx.tap();
    let next = 1 + rand(max);
    while (next === cur) next = 1 + rand(max);
    setReveal(next);
    const right = higher ? next > cur : next < cur;
    if (!right) { over.current = true; onProgress(`Streak ended at ${got}`); setTimeout(() => onDone("FAILURE", "wrong guess"), 600); return; }
    const n = got + 1;
    setGot(n);
    onProgress(`Streak ${n} / ${streak}`);
    if (n >= streak) { over.current = true; setTimeout(() => onDone("SUCCESS"), 500); return; }
    setTimeout(() => { setCur(next); setReveal(null); }, 550);
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">Streak {got} / {streak} · numbers 1 to {max}</div>
      <div className="hl-row">
        <div className="hl-card">{cur}</div>
        <div className="hl-card next">{reveal ?? "?"}</div>
      </div>
      <div className="choices2">
        <button className="btn choice big" onClick={() => guess(true)}>▲ Higher</button>
        <button className="btn choice big" onClick={() => guess(false)}>▼ Lower</button>
      </div>
    </div>
  );
}
