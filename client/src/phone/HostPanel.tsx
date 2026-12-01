import { useState } from "react";
import { emitAck, type RoomConnection } from "../network/socket";
import type { ClientContent } from "../state/content";
import { findForfeit, findGame } from "../state/content";
import { PawnDot, playerById } from "../components/common";

/** Host controls live on the host's phone because a TV remote can't drive a web page well. */
export function HostPanel({ conn, me, content }: { conn: RoomConnection; me: string; content: ClientContent | null }) {
  const s = conn.snapshot!;
  const send = conn.send;
  const active = playerById(s, s.activePlayerId);
  const activeName = active?.name ?? "player";
  const [showDebug, setShowDebug] = useState(false);
  const [log, setLog] = useState<string>("");
  const ready = s.players.filter((p) => p.ready).length;
  const inGame = s.phase !== "LOBBY" && s.phase !== "GAME_OVER";

  const confirmSend = (msg: string, type: string, payload?: Record<string, unknown>) => {
    if (confirm(msg)) send(type, payload);
  };

  const fetchLog = async () => {
    const r = await emitAck<unknown>(conn.socket, "room:debug-log", {});
    const text = JSON.stringify(r.ok ? r.data : r, null, 2);
    setLog(text);
    try {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `the-climb-${s.roomCode}-debug.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      /* the textarea below still shows it */
    }
  };

  return (
    <div className="col" style={{ paddingBottom: 24 }}>
      {s.pauseRequestedBy && !s.paused && (
        <div className="reminder row">
          ✋ {playerById(s, s.pauseRequestedBy)?.name} asked to pause.
          <span className="spacer" />
          <button className="btn btn-sm btn-primary" onClick={() => send("host:pause")}>Pause</button>
        </div>
      )}

      {/* ---------------- lobby */}
      {s.phase === "LOBBY" && (
        <>
          <div className="card col">
            <b>Preflight</b>
            <ul className="checklist" style={{ fontSize: 15 }}>
              <li className={ready >= s.minPlayers ? "ok" : ""}>{ready} Ready (need {s.minPlayers})</li>
              <li className={s.screen.connected ? "ok" : ""}>{s.screen.connected ? "Big screen connected" : "Big screen not connected. Open /tv on the TV."}</li>
              <li className={s.screen.renderer === "3d" || s.screen.renderer === "2d" ? "ok" : ""}>
                Board: {s.screen.renderer === "3d" ? "3D world" : s.screen.renderer === "2d" ? `2D board (${s.screen.detail})` : "loading"}
              </li>
              <li className="ok">Content validated</li>
            </ul>
          </div>
          <div className="card col">
            <b>Content</b>
            <div className="seg">
              <button className="btn" style={{ flex: 1 }} aria-pressed={s.settings.contentMode === "GREEN_ONLY"} onClick={() => send("host:settings", { contentMode: "GREEN_ONLY" })}>● Green only</button>
              <button className="btn" style={{ flex: 1 }} aria-pressed={s.settings.contentMode === "MIXED"} onClick={() => send("host:settings", { contentMode: "MIXED" })}>● + ▲ Mixed</button>
            </div>
            <span className="muted" style={{ fontSize: 14 }}>Mixed adds Red tiles: harder games and bolder forfeits. Only pick it if the whole group is in.</span>
          </div>
          <button className="btn btn-primary btn-huge" disabled={ready < s.minPlayers} onClick={() => send("game:start")}>
            {ready < s.minPlayers ? `Need ${s.minPlayers - ready} more Ready` : `Start game (${ready} players)`}
          </button>
          {s.players.some((p) => !p.ready) && ready >= s.minPlayers && <p className="muted" style={{ margin: 0 }}>Players who aren't Ready will sit this game out.</p>}
        </>
      )}

      {/* ---------------- turn controls */}
      {inGame && (
        <div className="card col">
          <div className="row"><b>Now:</b> {active && <PawnDot p={active} />} {activeName} · {s.phase.replace(/_/g, " ").toLowerCase()}</div>
          {s.activeMiniGame && <div className="muted">Game: {findGame(content, s.activeMiniGame.id)?.name} ({s.activeMiniGame.difficulty})</div>}
          {s.activeForfeitId && <div className="muted">Card: {findForfeit(content, s.activeForfeitId)?.name}</div>}
          {s.notice && <div className="reminder">{s.notice}</div>}

          {s.paused ? (
            <button className="btn btn-green btn-huge" onClick={() => send("host:resume")}>▶ Resume</button>
          ) : (
            <button className="btn btn-block" onClick={() => send("host:pause")}>⏸ Pause game</button>
          )}

          {s.phase === "WAITING_FOR_ROLL" && (
            <button className="btn btn-block" onClick={() => send("host:roll-for-player")}>🎲 Roll for {activeName}</button>
          )}
          {(s.phase === "MINIGAME_BRIEF" || s.phase === "MINIGAME_ACTIVE") && (
            <>
              <button className="btn btn-block" onClick={() => send("host:retry-minigame")}>↻ Restart mini-game</button>
              <button className="btn btn-block" onClick={() => send("host:skip-content")}>Skip mini-game (no forfeit)</button>
            </>
          )}
          {(s.phase === "FORFEIT_DECISION" || s.phase === "FORFEIT_ACTIVE") && (
            <>
              <button className="btn btn-green btn-huge" onClick={() => send("host:complete-forfeit")}>✓ Forfeit done</button>
              <button className="btn btn-block" onClick={() => send("host:skip-content")}>Skip this card</button>
            </>
          )}
          <button className="btn btn-block btn-ghost" onClick={() => confirmSend(`Skip ${activeName}'s turn?`, "host:skip-turn")}>Skip {activeName}'s turn</button>
        </div>
      )}

      {s.phase === "GAME_OVER" && (
        <div className="card col">
          <b>{playerById(s, s.winnerId)?.name ?? "Nobody"} won.</b>
          <button className="btn btn-primary btn-huge" onClick={() => send("host:play-again")}>Play again</button>
          {s.winnerId && !s.continueForFun && (
            <button className="btn btn-block" onClick={() => send("host:continue-for-fun")}>Continue for fun (others keep playing)</button>
          )}
        </div>
      )}

      {/* ---------------- players */}
      <div className="card col">
        <b>Players</b>
        {s.players.map((p) => (
          <div key={p.id} className="row wrap" style={{ gap: 6 }}>
            <PawnDot p={p} /> <span>{p.name}{p.id === s.hostPlayerId ? " 👑" : ""}{!p.connected ? " (offline)" : ""}</span>
            <span className="spacer" />
            {p.id !== me && (
              <>
                <button className="btn btn-sm" onClick={() => confirmSend(`Make ${p.name} the host?`, "host:transfer", { targetId: p.id })}>Make host</button>
                <button className="btn btn-sm btn-ghost" onClick={() => confirmSend(`Remove ${p.name}?`, "host:kick", { targetId: p.id })}>Remove</button>
              </>
            )}
          </div>
        ))}
      </div>

      {/* ---------------- settings */}
      <div className="card col">
        <b>Big screen settings</b>
        <div className="toggle-row" style={{ fontSize: 15 }}>
          <button className="btn btn-sm" aria-pressed={s.settings.muted} onClick={() => send("host:settings", { muted: !s.settings.muted })}>{s.settings.muted ? "🔇 Sound off" : "🔊 Sound on"}</button>
          <button className="btn btn-sm" onClick={() => send("host:settings", { reducedMotion: !s.settings.reducedMotion })}>{s.settings.reducedMotion ? "✓ " : ""}Reduced motion</button>
          <button className="btn btn-sm" onClick={() => send("host:settings", { highContrast: !s.settings.highContrast })}>{s.settings.highContrast ? "✓ " : ""}High contrast</button>
        </div>
        {inGame && <button className="btn btn-block btn-ghost" onClick={() => confirmSend("End this game and return everyone to the lobby?", "host:end-game")}>End game, back to lobby</button>}
      </div>

      {/* ---------------- debug */}
      <button className="btn btn-block btn-ghost btn-sm" onClick={() => setShowDebug(!showDebug)}>{showDebug ? "Hide" : "Show"} debug tools</button>
      {showDebug && (
        <div className="card col" style={{ fontSize: 14 }}>
          <div className="muted">Phase {s.phase} · rev {s.revision} · socket {conn.status} · screen {s.screen.connected ? "on" : "off"} / {s.screen.renderer} · build {s.buildVersion}</div>
          <div className="muted">Content: {content ? `${content.minigames.length} games, ${content.forfeits.length} forfeits` : "loading"}</div>
          <div className="row wrap" style={{ gap: 6 }}>
            <button className="btn btn-sm" onClick={() => send("host:debug", { action: "FORCE_SUCCESS" })}>Force success</button>
            <button className="btn btn-sm" onClick={() => send("host:debug", { action: "FORCE_FAILURE" })}>Force failure</button>
            <button className="btn btn-sm" onClick={() => send("host:debug", { action: "FORCE_TIER_RED" })}>Next tile Red</button>
            <button className="btn btn-sm" onClick={() => send("host:debug", { action: "FORCE_TIER_GREEN" })}>Next tile Green</button>
            <button className="btn btn-sm" onClick={() => send("host:debug", { action: "JUMP_NEAR_FINISH" })}>Everyone to tile 18</button>
          </div>
          <button className="btn btn-sm" onClick={fetchLog}>Download debug log</button>
          {log && <textarea readOnly value={log} style={{ width: "100%", height: 160, background: "#05081a", color: "#ccc", fontSize: 11 }} onFocus={(e) => e.currentTarget.select()} />}
        </div>
      )}
    </div>
  );
}
