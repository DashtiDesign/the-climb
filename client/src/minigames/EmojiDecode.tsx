import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { EMOJI_PUZZLES } from "./data";
import { num, shuffle, type MiniGameProps } from "./types";

export default function EmojiDecode({ config, onProgress, onDone }: MiniGameProps) {
  const rounds = num(config, "rounds", 4);
  const needed = num(config, "needed", 3);
  const [puzzles] = useState(() => shuffle(EMOJI_PUZZLES).slice(0, rounds).map((p) => ({ ...p, opts: shuffle([p.answer, ...p.decoys]) })));
  const [i, setI] = useState(0);
  const [c, setC] = useState(0);
  const [e, setE] = useState(0);
  const over = useRef(false);
  const p = puzzles[i];

  const pick = (o: string) => {
    if (over.current) return;
    sfx.tap();
    const nc = c + (o === p.answer ? 1 : 0);
    const ne = e + (o === p.answer ? 0 : 1);
    setC(nc); setE(ne);
    onProgress(`${nc} correct of ${i + 1}`);
    if (nc >= needed) { over.current = true; return onDone("SUCCESS"); }
    if (ne > rounds - needed) { over.current = true; return onDone("FAILURE", "too many errors"); }
    setI(i + 1);
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">{i + 1} of {rounds} · need {needed}</div>
      <div className="emoji-big" role="img" aria-label="emoji clue">{p.emoji}</div>
      <div className="choices1">
        {p.opts.map((o) => <button key={o} className="btn choice" onClick={() => pick(o)}>{o}</button>)}
      </div>
    </div>
  );
}
