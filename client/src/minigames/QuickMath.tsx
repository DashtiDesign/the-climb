import { useRef, useState } from "react";
import { sfx } from "../state/audio";
import { num, rand, shuffle, str, type MiniGameProps } from "./types";

function makeQ(maxOp: number, ops: string) {
  const op = ops[rand(ops.length)];
  let a = 1 + rand(maxOp);
  let b = 1 + rand(maxOp);
  let ans: number;
  if (op === "-") { if (b > a) [a, b] = [b, a]; ans = a - b; }
  else if (op === "x") { a = 2 + rand(9); b = 2 + rand(9); ans = a * b; }
  else ans = a + b;
  const opts = new Set([ans]);
  while (opts.size < 4) {
    const d = ans + (rand(2) ? 1 : -1) * (1 + rand(op === "x" ? 12 : 5));
    if (d >= 0) opts.add(d);
  }
  return { text: `${a} ${op === "x" ? "×" : op === "-" ? "−" : "+"} ${b}`, ans, opts: shuffle([...opts]) };
}

export default function QuickMath({ config, onProgress, onDone }: MiniGameProps) {
  const needed = num(config, "needed", 5);
  const maxErrors = num(config, "maxErrors", 3);
  const maxOp = num(config, "maxOperand", 12);
  const ops = str(config, "ops", "+-");
  const [q, setQ] = useState(() => makeQ(maxOp, ops));
  const [c, setC] = useState(0);
  const [e, setE] = useState(0);
  const over = useRef(false);

  const pick = (v: number) => {
    if (over.current) return;
    sfx.tap();
    const nc = c + (v === q.ans ? 1 : 0);
    const ne = e + (v === q.ans ? 0 : 1);
    setC(nc); setE(ne);
    onProgress(`${nc} correct, ${ne} wrong`);
    if (nc >= needed) { over.current = true; return onDone("SUCCESS"); }
    if (ne >= maxErrors) { over.current = true; return onDone("FAILURE", "three errors"); }
    setQ(makeQ(maxOp, ops));
  };

  return (
    <div className="mg-center col">
      <div className="mg-hint">{c}/{needed} correct · {e}/{maxErrors} mistakes</div>
      <div className="mg-question">{q.text} = ?</div>
      <div className="choices2">
        {q.opts.map((o) => <button key={o} className="btn choice big" onClick={() => pick(o)}>{o}</button>)}
      </div>
    </div>
  );
}
