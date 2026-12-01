import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, type MiniGameProps } from "./types";

const ICONS = ["⭐", "🎲", "🍩", "🎈", "👑"];
const BASKET_W = 96;
const ITEM = 44;

interface Item { id: number; x: number; born: number; icon: string }

export default function CatchChaos({ config, onProgress, onDone }: MiniGameProps) {
  const target = num(config, "target", 10);
  const maxMiss = num(config, "maxMiss", 4);
  const spawnMs = num(config, "spawnMs", 900);
  const fallMs = num(config, "fallMs", 2600);
  const arena = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 320, h: 400 });
  const [basketX, setBasketX] = useState(160);
  const basketRef = useRef(160);
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef<Item[]>([]);
  const [now, setNow] = useState(performance.now());
  const stats = useRef({ caught: 0, missed: 0, over: false });
  const [, force] = useState(0);
  const nextId = useRef(0);

  useEffect(() => {
    const r = arena.current!.getBoundingClientRect();
    setSize({ w: r.width, h: r.height });
    basketRef.current = r.width / 2;
    setBasketX(r.width / 2);
  }, []);

  useEffect(() => {
    const spawn = setInterval(() => {
      if (stats.current.over) return;
      itemsRef.current = [...itemsRef.current, { id: nextId.current++, x: ITEM / 2 + rand(Math.max(1, size.w - ITEM)), born: performance.now(), icon: ICONS[rand(ICONS.length)] }];
      setItems(itemsRef.current);
    }, spawnMs);
    let raf = 0;
    const loop = () => {
      const t = performance.now();
      const keep: Item[] = [];
      let changed = false;
      for (const it of itemsRef.current) {
        const p = (t - it.born) / fallMs;
        if (p < 1) { keep.push(it); continue; }
        changed = true;
        const s = stats.current;
        if (s.over) continue;
        if (Math.abs(it.x - basketRef.current) <= BASKET_W / 2 + ITEM / 3) { s.caught++; sfx.tap(); }
        else s.missed++;
        onProgress(`Caught ${s.caught} / ${target}, missed ${s.missed}`);
        if (s.caught >= target) { s.over = true; onDone("SUCCESS"); }
        else if (s.missed > maxMiss) { s.over = true; onDone("FAILURE", "too many misses"); }
      }
      if (changed) { itemsRef.current = keep; setItems(keep); force((x) => x + 1); }
      setNow(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { clearInterval(spawn); cancelAnimationFrame(raf); };
  }, [size.w]);

  const move = (e: React.PointerEvent) => {
    const r = arena.current!.getBoundingClientRect();
    const x = Math.max(BASKET_W / 2, Math.min(r.width - BASKET_W / 2, e.clientX - r.left));
    basketRef.current = x;
    setBasketX(x);
  };

  const catchY = size.h - 70;
  return (
    <div className="mg-fill">
      <div className="mg-score">Caught {stats.current.caught}/{target} · Missed {stats.current.missed}/{maxMiss}</div>
      <div
        ref={arena}
        className="mg-arena"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); move(e); }}
        onPointerMove={(e) => e.buttons || e.pointerType === "touch" ? move(e) : undefined}
      >
        {items.map((it) => {
          const p = Math.min(1, (now - it.born) / fallMs);
          return <div key={it.id} className="falling" style={{ transform: `translate(${it.x - ITEM / 2}px, ${p * catchY}px)` }}>{it.icon}</div>;
        })}
        <div className="basket" style={{ transform: `translate(${basketX - BASKET_W / 2}px, ${catchY + 10}px)`, width: BASKET_W }}>🧺</div>
        <div className="drag-hint">Drag here ◀ ▶</div>
      </div>
    </div>
  );
}
