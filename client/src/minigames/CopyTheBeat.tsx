import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, type MiniGameProps } from "./types";

export default function CopyTheBeat({ config, onProgress, onDone }: MiniGameProps) {
  const beats = num(config, "beats", 4);
  const shortMs = num(config, "shortMs", 400);
  const longMs = num(config, "longMs", 900);
  const [gaps] = useState(() => {
    const g: Array<"S" | "L"> = [];
    for (let i = 0; i < beats - 1; i++) g.push(rand(2) ? "S" : "L");
    if (beats > 2 && g.every((x) => x === g[0])) g[rand(g.length)] = g[0] === "S" ? "L" : "S";
    return g;
  });
  const [phase, setPhase] = useState<"watch" | "play">("watch");
  const [pulse, setPulse] = useState(false);
  const [taps, setTaps] = useState<number[]>([]);
  const over = useRef(false);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 600;
    for (let i = 0; i < beats; i++) {
      timers.push(setTimeout(() => { setPulse(true); sfx.tap(); }, t));
      timers.push(setTimeout(() => setPulse(false), t + 180));
      if (i < beats - 1) t += gaps[i] === "S" ? shortMs : longMs;
    }
    timers.push(setTimeout(() => setPhase("play"), t + 700));
    return () => timers.forEach(clearTimeout);
  }, []);

  const tap = () => {
    if (phase !== "play" || over.current) return;
    sfx.tap();
    setPulse(true);
    setTimeout(() => setPulse(false), 120);
    const n = [...taps, performance.now()];
    setTaps(n);
    onProgress(`${n.length} / ${beats} beats`);
    if (n.length < beats) return;
    over.current = true;
    const threshold = (shortMs + longMs) / 2;
    const ok = gaps.every((g, i) => {
      const d = n[i + 1] - n[i];
      return g === "S" ? d < threshold : d >= threshold;
    });
    onDone(ok ? "SUCCESS" : "FAILURE", ok ? undefined : "rhythm off");
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">{phase === "watch" ? `Watch ${beats} pulses` : `Tap the rhythm · ${taps.length} / ${beats}`}</div>
      <button className={`beat-pad ${pulse ? "on" : ""}`} onPointerDown={tap} aria-label="beat pad">
        {phase === "watch" ? "👀" : "TAP"}
      </button>
    </div>
  );
}
