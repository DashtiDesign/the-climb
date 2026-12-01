import { useState } from "react";
import { useContent } from "../state/content";
import { MiniGameRunner } from "../minigames/Runner";
import { prefersReducedMotion } from "../state/session";
import { GameIcon } from "../components/common";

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
      <div className="phone-bg"><div className="phone">
        <MiniGameRunner
          key={`${def.id}-${tier}-${runKey}`}
          def={def}
          difficulty={tier}
          practice
          reducedMotion={prefersReducedMotion()}
          onFinish={(o, d) => { setLast(`${def.name}: ${o}${d ? ` (${d})` : ""}`); setId(null); }}
        />
        <button className="btn btn-block" onClick={() => setId(null)}>Back to list</button>
      </div></div>
    );

  return (
    <div className="phone-bg"><div className="phone">
      <div className="phone-main" style={{ justifyContent: "flex-start" }}>
        <div className="row"><h1 className="title-text">Practice</h1><span className="spacer" /><a className="btn btn-sm" href="/" style={{ textDecoration: "none", display: "grid", placeItems: "center" }}>Home</a></div>
        <div className="card col">
          <p className="lead">Try any mini-game. Nothing counts.</p>
          <div className="tabs">
            <button className="btn" aria-pressed={tier === "GREEN"} onClick={() => setTier("GREEN")}>● Green</button>
            <button className="btn" aria-pressed={tier === "RED"} onClick={() => setTier("RED")}>▲ Red</button>
          </div>
        </div>
        {last && <div className="reminder">{last}</div>}
        {!content && <p className="muted">Loading…</p>}
        <div className="game-list">
          {content?.minigames.map((g) => (
            <button key={g.id} className="btn btn-block" onClick={() => { setId(g.id); setRunKey((k) => k + 1); }}>
              <GameIcon id={g.id} className="" />
              <div><div>{g.name}</div><div className="muted" style={{ fontSize: 14, fontWeight: 700 }}>{g.instructions}</div></div>
            </button>
          ))}
        </div>
      </div>
    </div></div>
  );
}
