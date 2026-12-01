import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { PARTY_WORDS } from "./data";
import { num, shuffle, type MiniGameProps } from "./types";

function scramble(w: string) {
  let s = w;
  for (let i = 0; i < 20 && s === w; i++) s = shuffle(w.split("")).join("");
  return s.split("").map((ch, i) => ({ ch, key: i }));
}

export default function WordScramble({ config, onProgress, onDone }: MiniGameProps) {
  const count = num(config, "words", 1);
  const maxLen = num(config, "maxLen", 6);
  const [words] = useState(() => shuffle(PARTY_WORDS.filter((w) => w.length >= 4 && w.length <= maxLen)).slice(0, count));
  const [idx, setIdx] = useState(0);
  const [tiles, setTiles] = useState(() => scramble(words[0]));
  const [picked, setPicked] = useState<number[]>([]);
  const [shake, setShake] = useState(false);
  const over = useRef(false);
  const word = words[idx];

  const tap = (key: number) => {
    if (over.current || picked.includes(key)) return;
    sfx.tap();
    const next = [...picked, key];
    setPicked(next);
    if (next.length === word.length) {
      const guess = next.map((k) => tiles.find((t) => t.key === k)!.ch).join("");
      if (guess === word) {
        const n = idx + 1;
        onProgress(`${n} / ${count} words`);
        if (n >= count) { over.current = true; onDone("SUCCESS"); return; }
        setIdx(n);
        setTiles(scramble(words[n]));
        setPicked([]);
      } else {
        setShake(true);
        setTimeout(() => { setShake(false); setPicked([]); }, 450);
      }
    }
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">Word {idx + 1} of {count} · tap a placed letter to undo</div>
      <div className={`slots ${shake ? "shake" : ""}`}>
        {[...Array(word.length).keys()].map((i) => {
          const k = picked[i];
          return (
            <button key={i} className="slot" onClick={() => k !== undefined && setPicked(picked.slice(0, i))}>
              {k !== undefined ? tiles.find((t) => t.key === k)!.ch : ""}
            </button>
          );
        })}
      </div>
      <div className="letters">
        {tiles.map((t) => (
          <button key={t.key} className="btn letter" disabled={picked.includes(t.key)} onClick={() => tap(t.key)}>{t.ch}</button>
        ))}
      </div>
    </div>
  );
}
