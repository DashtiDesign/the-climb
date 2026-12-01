import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, shuffle, type MiniGameProps } from "./types";

export default function MemoryGrid({ config, onProgress, onDone }: MiniGameProps) {
  const cells = num(config, "cells", 4);
  const showMs = num(config, "showMs", 2500);
  const [lit] = useState(() => new Set(shuffle([...Array(16).keys()]).slice(0, cells)));
  const [showing, setShowing] = useState(true);
  const [found, setFound] = useState<Set<number>>(new Set());
  const [wrong, setWrong] = useState<number | null>(null);
  const over = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setShowing(false), showMs);
    return () => clearTimeout(t);
  }, [showMs]);

  const tap = (i: number) => {
    if (showing || over.current || found.has(i)) return;
    if (!lit.has(i)) {
      over.current = true;
      setWrong(i);
      onDone("FAILURE", "wrong cell");
      return;
    }
    sfx.tap();
    const n = new Set(found).add(i);
    setFound(n);
    onProgress(`${n.size} / ${cells}`);
    if (n.size === cells) { over.current = true; onDone("SUCCESS"); }
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">{showing ? `Remember these ${cells} stars` : `Tap the ${cells} cells · ${found.size} found`}</div>
      <div className="grid4">
        {[...Array(16).keys()].map((i) => {
          const show = (showing && lit.has(i)) || found.has(i);
          return (
            <button key={i} className={`cell ${show ? "on" : ""} ${wrong === i ? "bad" : ""}`} onPointerDown={() => tap(i)} aria-label={`cell ${i + 1}${show ? " star" : ""}`}>
              {show ? "★" : wrong === i ? "✕" : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}
