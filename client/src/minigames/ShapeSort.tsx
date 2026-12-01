import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, type MiniGameProps } from "./types";

const SHAPES = [
  { id: "circle", label: "Circle" },
  { id: "square", label: "Square" },
  { id: "triangle", label: "Triangle" },
  { id: "star", label: "Star" },
] as const;
type ShapeId = (typeof SHAPES)[number]["id"];

export function ShapeIcon({ id, size = 56, outline = false }: { id: ShapeId; size?: number; outline?: boolean }) {
  const common = { fill: outline ? "none" : "url(#stripes)", stroke: "#ffc83d", strokeWidth: 4, strokeDasharray: outline ? "6 5" : undefined };
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" aria-hidden>
      <defs>
        <pattern id="stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#2a3470" />
          <rect width="4" height="8" fill="#ffc83d" />
        </pattern>
      </defs>
      {id === "circle" && <circle cx="30" cy="30" r="24" {...common} />}
      {id === "square" && <rect x="8" y="8" width="44" height="44" rx="4" {...common} />}
      {id === "triangle" && <polygon points="30,6 55,52 5,52" {...common} />}
      {id === "star" && <polygon points="30,4 37,22 56,22 41,34 47,54 30,42 13,54 19,34 4,22 23,22" {...common} />}
    </svg>
  );
}

export default function ShapeSort({ config, onProgress, onDone }: MiniGameProps) {
  const target = num(config, "target", 8);
  const maxWrong = num(config, "maxWrong", 3);
  const shapes = SHAPES.slice(0, num(config, "shapes", 3));
  const [cur, setCur] = useState<ShapeId>(() => shapes[rand(shapes.length)].id);
  const [sorted, setSorted] = useState(0);
  const [wrong, setWrong] = useState(0);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const over = useRef(false);

  const drop = (gate: ShapeId) => {
    if (over.current) return;
    if (gate === cur) {
      sfx.tap();
      const n = sorted + 1;
      setSorted(n);
      onProgress(`${n} / ${target} sorted`);
      if (n >= target) { over.current = true; return onDone("SUCCESS"); }
    } else {
      const w = wrong + 1;
      setWrong(w);
      if (w >= maxWrong) { over.current = true; return onDone("FAILURE", "three wrong drops"); }
    }
    let next = shapes[rand(shapes.length)].id;
    if (next === cur && Math.random() < 0.5) next = shapes[rand(shapes.length)].id;
    setCur(next);
  };

  const onUp = (e: React.PointerEvent) => {
    setDrag(null);
    const self = e.currentTarget as HTMLElement;
    self.style.visibility = "hidden";
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-gate]") as HTMLElement | null;
    self.style.visibility = "";
    if (el) drop(el.dataset.gate as ShapeId);
  };

  return (
    <div className="mg-fill">
      <div className="mg-score">{sorted}/{target} sorted · {wrong}/{maxWrong} wrong</div>
      <div className="gates">
        {shapes.map((s) => (
          <button key={s.id} className="gate" data-gate={s.id} onClick={() => drop(s.id)} aria-label={`${s.label} gate`}>
            <ShapeIcon id={s.id} size={48} outline />
            <span>{s.label}</span>
          </button>
        ))}
      </div>
      <div className="shape-home">
        <div
          className="shape-drag"
          style={{ touchAction: "none", transform: drag ? `translate(${drag.x}px, ${drag.y}px) scale(1.1)` : undefined }}
          onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); setDrag({ x: 0, y: 0 }); (e.currentTarget as any)._s = { x: e.clientX, y: e.clientY }; }}
          onPointerMove={(e) => { const s = (e.currentTarget as any)._s; if (drag && s) setDrag({ x: e.clientX - s.x, y: e.clientY - s.y }); }}
          onPointerUp={onUp}
          onPointerCancel={() => setDrag(null)}
          aria-label={`shape ${cur}`}
        >
          <ShapeIcon id={cur} size={96} />
        </div>
        <div className="mg-hint">Drag up to a gate, or tap the gate</div>
      </div>
    </div>
  );
}
