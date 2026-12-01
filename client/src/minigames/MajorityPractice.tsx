import { useState } from "react";
import type { MiniGameProps } from "./types";

/** Practice-only stand-in. The real Majority Mind is run by the server with group votes. */
export default function MajorityPractice({ onDone }: MiniGameProps) {
  const [pick, setPick] = useState<string | null>(null);
  return (
    <div className="mg-center col">
      <div className="mg-question small">Holiday?</div>
      <div className="choices1">
        {["Beach", "Mountains"].map((o) => (
          <button key={o} className={`btn choice ${pick === o ? "selected" : ""}`} onClick={() => { setPick(o); setTimeout(() => onDone("SUCCESS"), 800); }}>{o}</button>
        ))}
      </div>
      <div className="mg-hint">In the real game, everyone else votes at the same time. Match the majority.</div>
    </div>
  );
}
