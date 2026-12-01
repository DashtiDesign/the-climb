import { useState } from "react";
import { useContent } from "../state/content";
import { MiniGameRunner } from "../minigames/Runner";
import { prefersReducedMotion } from "../state/session";

/** Try any mini-game on a phone without a room. Nothing is sent to the server. */
export function PracticePage() {
  const content = useContent();
  const params = new URLSearchParams(window.location.search);
  const [id, setId] = useState<string | null>(params.get("id"));
  const [tier, setTier] = useState<"GREEN" | "RED">(params.get("tier") === "RED" ? "RED" : "GREEN");
  const [last, setLast] = useState<string | null>(null);
  const [runKey, setRunKey] = useState(0);
  const def = content?.minigames.find((g) => g.id === id);

  if (def)
    return (
      <div className="phone">
        <MiniGameRunner
          key={`${def.id}-${tier}-${runKey}`}
          def={def}
          difficulty={tier}
          practice
          reducedMotion={prefersReducedMotion()}
          onFinish={(o, d) => { setLast(`${def.name}: ${o}${d ? ` (${d})` : ""}`); setId(null); }}
        />
        <button className="btn btn-block btn-ghost" onClick={() => setId(null)}>Back to list</button>
      </div>
    );

  return (
    <div className="phone">
      <div className="phone-main" style={{ justifyContent: "flex-start" }}>
        <div className="row"><h1>Practice</h1><span className="spacer" /><a className="btn btn-sm btn-ghost" href="/">Home</a></div>
        <p className="lead">Try any mini-game. Nothing counts.</p>
        <div className="seg">
          <button className="btn" style={{ flex: 1 }} aria-pressed={tier === "GREEN"} onClick={() => setTier("GREEN")}>● Green</button>
          <button className="btn" style={{ flex: 1 }} aria-pressed={tier === "RED"} onClick={() => setTier("RED")}>▲ Red</button>
        </div>
        {last && <div className="reminder">{last}</div>}
        {!content && <p className="muted">Loading…</p>}
        {content?.minigames.map((g) => (
          <button key={g.id} className="btn btn-block" style={{ textAlign: "left", display: "block" }} onClick={() => { setId(g.id); setRunKey((k) => k + 1); }}>
            <div>{g.name}</div>
            <div className="muted" style={{ fontSize: 14, fontWeight: 600 }}>{g.instructions}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
