import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { INK_COLORS } from "./data";
import { num, rand, type MiniGameProps } from "./types";

function makeRound() {
  const word = INK_COLORS[rand(4)];
  let ink = INK_COLORS[rand(4)];
  // Mostly mismatched, which is the point.
  while (ink.id === word.id && Math.random() < 0.85) ink = INK_COLORS[rand(4)];
  return { word, ink };
}

export default function ColorTrap({ config, onProgress, onDone }: MiniGameProps) {
  const rounds = num(config, "rounds", 9);
  const needed = num(config, "needed", 7);
  const [round, setRound] = useState(makeRound);
  const [correct, setCorrect] = useState(0);
  const [errors, setErrors] = useState(0);
  const over = useRef(false);

  const answer = (id: string) => {
    if (over.current) return;
    sfx.tap();
    let c = correct;
    let e = errors;
    if (id === round.ink.id) c++;
    else e++;
    setCorrect(c);
    setErrors(e);
    onProgress(`${c} correct, ${e} wrong`);
    if (c >= needed) { over.current = true; return onDone("SUCCESS"); }
    if (e > rounds - needed) { over.current = true; return onDone("FAILURE", "too many errors"); }
    setRound(makeRound());
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">Tap the INK colour · {correct}/{needed} · mistakes {errors}/{rounds - needed}</div>
      <div className="stroop" style={{ color: round.ink.hex }} aria-label={`word ${round.word.name}`}>{round.word.name.toUpperCase()}</div>
      <div className="choices2">
        {INK_COLORS.map((c) => (
          <button key={c.id} className="btn choice" onClick={() => answer(c.id)}>
            <span className="swatch" style={{ background: c.hex }} /> {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
