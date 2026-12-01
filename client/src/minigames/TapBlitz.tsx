import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, type MiniGameProps } from "./types";

interface Orb { id: number; x: number; y: number; vx: number; vy: number }
const SIZE = 64;

export default function TapBlitz({ config, reducedMotion, onProgress, onDone }: MiniGameProps) {
  const target = num(config, "target", 12);
  const speed = num(config, "speed", 1) * (reducedMotion ? 0 : 1);
  const arena = useRef<HTMLDivElement>(null);
  const [orbs, setOrbs] = useState<Orb[]>([]);
  const [hits, setHits] = useState(0);
  const hitsRef = useRef(0);
  const nextId = useRef(0);

  const spawn = (w: number, h: number): Orb => {
    const a = Math.random() * Math.PI * 2;
    const v = (90 + Math.random() * 80) * speed;
    return { id: nextId.current++, x: Math.random() * (w - SIZE), y: Math.random() * (h - SIZE), vx: Math.cos(a) * v, vy: Math.sin(a) * v };
  };

  useEffect(() => {
    const el = arena.current!;
    const { width, height } = el.getBoundingClientRect();
    setOrbs([spawn(width, height), spawn(width, height), spawn(width, height)]);
    if (!speed) return;
    let raf = 0;
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const r = el.getBoundingClientRect();
      setOrbs((os) =>
        os.map((o) => {
          let { x, y, vx, vy } = o;
          x += vx * dt;
          y += vy * dt;
          if (x < 0 || x > r.width - SIZE) { vx = -vx; x = Math.max(0, Math.min(r.width - SIZE, x)); }
          if (y < 0 || y > r.height - SIZE) { vy = -vy; y = Math.max(0, Math.min(r.height - SIZE, y)); }
          return { ...o, x, y, vx, vy };
        })
      );
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const hit = (id: number) => {
    sfx.tap();
    const r = arena.current!.getBoundingClientRect();
    setOrbs((os) => os.map((o) => (o.id === id ? spawn(r.width, r.height) : o)));
    const n = ++hitsRef.current;
    setHits(n);
    onProgress(`${n} / ${target}`);
    if (n >= target) onDone("SUCCESS");
  };

  return (
    <div className="mg-fill">
      <div className="mg-score">{hits} / {target}</div>
      <div ref={arena} className="mg-arena">
        {orbs.map((o) => (
          <button
            key={o.id}
            className="orb"
            aria-label="orb"
            style={{ transform: `translate(${o.x}px, ${o.y}px)`, width: SIZE, height: SIZE }}
            onPointerDown={(e) => { e.preventDefault(); hit(o.id); }}
          >★</button>
        ))}
      </div>
    </div>
  );
}
