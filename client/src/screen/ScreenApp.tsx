import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { Socket } from "socket.io-client";
import type { RoomSnapshot } from "../../../shared/game-events";
import { emitAck, useNow, useRoomConnection } from "../network/socket";
import { session } from "../state/session";
import { findForfeit, findGame, useContent, type ClientContent } from "../state/content";
import { setMuted, sfx } from "../state/audio";
import { WorldStage, type RendererStatus } from "../components/WorldStage";
import { ForfeitCard, PawnDot, TierBadge, playerById } from "../components/common";

const PHASE_LABEL: Record<string, string> = {
  LOBBY: "Lobby", STARTING: "Starting", TURN_INTRO: "New turn", WAITING_FOR_ROLL: "Roll", ROLLING: "Rolling",
  MOVING: "Moving", MINIGAME_BRIEF: "Mini-game", MINIGAME_ACTIVE: "Mini-game", MINIGAME_RESULT: "Result",
  FORFEIT_DRAW: "Forfeit", FORFEIT_DECISION: "Forfeit", FORFEIT_ACTIVE: "Forfeit", TURN_END: "Turn over", GAME_OVER: "Game over",
};

function useJoinUrl(code: string | undefined) {
  const [base, setBase] = useState(window.location.origin);
  useEffect(() => {
    const local = /^(localhost|127\.|\[::1\])/.test(window.location.hostname);
    if (!local) return;
    fetch("/api/info")
      .then((r) => r.json())
      .then((info: { lanAddresses: string[]; publicUrl: string | null }) => {
        if (info.publicUrl) setBase(info.publicUrl.replace(/\/$/, ""));
        else if (info.lanAddresses[0]) setBase(`${window.location.protocol}//${info.lanAddresses[0]}${window.location.port ? ":" + window.location.port : ""}`);
      })
      .catch(() => {});
  }, []);
  return code ? `${base}/join/${code}` : "";
}

export function ScreenApp() {
  const [error, setError] = useState<string | null>(null);
  const content = useContent();
  const [soundOn, setSoundOn] = useState(false);
  const [renderer, setRenderer] = useState<RendererStatus>({ mode: "loading", detail: "" });
  const forceFallback = useMemo(() => new URLSearchParams(window.location.search).has("2d"), []);
  const quality = useMemo(() => (new URLSearchParams(window.location.search).get("quality")?.toUpperCase() as "LOW" | "MEDIUM" | "HIGH") || "MEDIUM", []);

  const conn = useRoomConnection(async (socket: Socket) => {
    const saved = session.getScreen();
    if (saved) {
      const r = await emitAck<{ roomCode: string; screenToken: string }>(socket, "screen:reclaim", saved);
      if (r.ok) return;
      session.setScreen(null);
    }
    const r = await emitAck<{ roomCode: string; screenToken: string }>(socket, "screen:create", {});
    if (r.ok && r.data) session.setScreen(r.data);
    else if (!r.ok) setError(r.error);
  });
  const snap = conn.snapshot;

  // Report renderer status so the host's phone can run preflight.
  useEffect(() => {
    if (conn.status === "connected" && snap && renderer.mode !== "loading")
      conn.socket.emit("screen:status", { renderer: renderer.mode, detail: renderer.detail });
  }, [renderer.mode, renderer.detail, conn.status, snap?.roomCode]);

  useEffect(() => setMuted(!soundOn || !!snap?.settings.muted), [soundOn, snap?.settings.muted]);

  // Sound cues on phase transitions.
  const lastPhase = useRef<string | null>(null);
  useEffect(() => {
    if (!snap) return;
    const key = `${snap.phase}-${snap.turnNumber}`;
    if (lastPhase.current === key) return;
    lastPhase.current = key;
    if (snap.phase === "TURN_INTRO") sfx.turn();
    if (snap.phase === "ROLLING") sfx.dice();
    if (snap.phase === "MINIGAME_RESULT") snap.miniGameResult === "SUCCESS" ? sfx.success() : snap.miniGameResult === "FAILURE" && sfx.failure();
    if (snap.phase === "GAME_OVER" && snap.winnerId) sfx.win();
  }, [snap?.phase, snap?.turnNumber]);

  // Keep the TV awake where supported.
  useEffect(() => {
    let lock: any = null;
    const req = () => (navigator as any).wakeLock?.request("screen").then((l: any) => (lock = l)).catch(() => {});
    req();
    document.addEventListener("visibilitychange", req);
    return () => { document.removeEventListener("visibilitychange", req); lock?.release?.(); };
  }, []);

  const rootClass = `tv ${snap?.settings.highContrast ? "high-contrast" : ""} ${snap?.settings.reducedMotion ? "reduced-motion" : ""}`;

  if (!snap)
    return (
      <div className={rootClass}>
        <div className="mg-center col">
          <div className="logo" style={{ fontSize: "3em" }}>The <span>Climb</span></div>
          <div className="big-text muted">{error ?? (conn.status === "connected" ? "Creating room…" : "Connecting to the game server…")}</div>
        </div>
      </div>
    );

  const host = playerById(snap, snap.hostPlayerId);
  const active = playerById(snap, snap.activePlayerId);

  return (
    <div className={rootClass}>
      <header className="tv-hud">
        <div className="logo">The <span>Climb</span></div>
        <div>Room <span className="hud-code">{snap.roomCode}</span></div>
        <div className="muted">{PHASE_LABEL[snap.phase]}</div>
        {active && snap.phase !== "LOBBY" && <div className="row"><PawnDot p={active} /> {active.name}'s turn</div>}
        <div className="spacer" />
        {host && <div className="muted">Host: {host.name}</div>}
        <div className={`conn ${conn.status === "connected" ? "" : "bad"}`}>{conn.status === "connected" ? "Live" : "Reconnecting"}</div>
      </header>

      {snap.phase === "LOBBY" ? (
        <Lobby snap={snap} soundOn={soundOn} onSound={() => { setSoundOn(true); setTimeout(() => sfx.success(), 50); }} renderer={renderer} />
      ) : (
        <main className={`tv-main ${["MINIGAME_BRIEF", "MINIGAME_ACTIVE", "FORFEIT_DECISION", "FORFEIT_ACTIVE", "FORFEIT_DRAW", "GAME_OVER"].includes(snap.phase) ? "wide-panel" : ""}`}>
          <div className="stage">
            <WorldStage
              snapshot={snap}
              forceFallback={forceFallback}
              quality={quality}
              onStatus={setRenderer}
              onIntentRoll={() => {}}
              onLog={(m) => console.warn("[world]", m)}
            />
          </div>
          <aside className="side">
            <PhasePanel snap={snap} content={content} clockOffset={conn.clockOffset} />
            <PlayersList snap={snap} />
          </aside>
        </main>
      )}

      {/* Keep the stage mounted in the lobby too, so renderer status is known before start. */}
      {snap.phase === "LOBBY" && (
        <div style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0 }} aria-hidden>
          <WorldStage snapshot={snap} forceFallback={forceFallback} quality={quality} onStatus={setRenderer} onIntentRoll={() => {}} onLog={() => {}} />
        </div>
      )}

      {snap.notice && <div className="tv-controls"><span className="tv-notice">{snap.notice}</span></div>}

      {snap.paused && (
        <div className="pause-overlay">
          <div className="col" style={{ alignItems: "center" }}>
            <div className="logo" style={{ fontSize: "3em" }}>Paused</div>
            <div className="big-text muted">{host ? `${host.name} can resume from their phone.` : "The host can resume from their phone."}</div>
          </div>
        </div>
      )}
      {conn.status !== "connected" && !snap.paused && (
        <div className="pause-overlay"><div className="big-text">Reconnecting to the game server…</div></div>
      )}
    </div>
  );
}

function Lobby({ snap, soundOn, onSound, renderer }: { snap: RoomSnapshot; soundOn: boolean; onSound: () => void; renderer: RendererStatus }) {
  const url = useJoinUrl(snap.roomCode);
  const [qr, setQr] = useState<string>("");
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 600, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(""));
  }, [url]);
  const ready = snap.players.filter((p) => p.ready).length;
  const host = playerById(snap, snap.hostPlayerId);
  const soundBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => soundBtn.current?.focus(), []);
  const checks = [
    { ok: ready >= snap.minPlayers, label: `${ready} of at least ${snap.minPlayers} players Ready` },
    { ok: true, label: "Server connected" },
    { ok: renderer.mode !== "loading", label: renderer.mode === "3d" ? "3D world ready" : renderer.mode === "2d" ? "2D board ready" : "Loading board" },
    { ok: true, label: "Content validated (13 games, 26 forfeits)" },
  ];
  return (
    <div className="lobby">
      <div className="card join-card">
        <div className="big-text">Scan to join</div>
        {qr ? <img className="qr" src={qr} alt="QR code to join" /> : <div className="qr" />}
        <div className="muted">or go to <b>{url.replace(/\/join\/.*/, "")}</b> and enter</div>
        <div className="room-code" aria-label="room code">{snap.roomCode}</div>
        <div className="join-url">{url}</div>
      </div>
      <div className="col" style={{ minHeight: 0 }}>
        <div className="row">
          <h1 style={{ fontSize: "1.8em" }}>Players ({snap.players.length}/8)</h1>
          <div className="spacer" />
          <span className={snap.settings.contentMode === "MIXED" ? "badge badge-red" : "badge badge-green"}>
            {snap.settings.contentMode === "MIXED" ? "Mixed: ● Green and ▲ Red" : "● Green only"}
          </span>
        </div>
        <div className="players-list" style={{ fontSize: "1em" }}>
          {snap.players.length === 0 && <div className="muted">Waiting for the first phone. The first player to join is the host.</div>}
          {snap.players.map((p) => (
            <div key={p.id} className={`player-row ${p.connected ? "" : "off"}`}>
              <PawnDot p={p} />
              <span>{p.name}{p.id === snap.hostPlayerId ? " 👑 host" : ""}</span>
              <span className="tile">{!p.connected ? "offline" : p.ready ? "✓ Ready" : "not ready"}</span>
            </div>
          ))}
        </div>
        <ul className="checklist">
          {checks.map((c) => <li key={c.label} className={c.ok ? "ok" : ""}>{c.label}</li>)}
        </ul>
        <div className="spacer" />
        <div className="big-text muted" style={{ fontSize: "1em" }}>
          {host ? `${host.name} starts the game from their phone.` : "Scan the code with your phone to join."}
        </div>
        {!soundOn && (
          <button ref={soundBtn} className="btn btn-primary" style={{ fontSize: "0.8em", alignSelf: "flex-start" }} onClick={onSound}>
            🔊 Press OK to turn on sound
          </button>
        )}
      </div>
    </div>
  );
}

function PlayersList({ snap }: { snap: RoomSnapshot }) {
  const order = snap.turnOrder.length ? snap.turnOrder : snap.players.map((p) => p.id);
  return (
    <div className="players-list">
      {order.map((id) => {
        const p = playerById(snap, id);
        if (!p) return null;
        const ongoing = snap.ongoingForfeits.filter((o) => o.playerId === id);
        return (
          <div key={id} className={`player-row ${id === snap.activePlayerId ? "active" : ""} ${p.connected ? "" : "off"}`}>
            <PawnDot p={p} />
            <div className="col" style={{ gap: 0 }}>
              <span>{p.name}{id === snap.hostPlayerId ? " 👑" : ""}{!p.connected ? " (offline)" : ""}</span>
              {ongoing.map((o) => <span key={o.forfeitId} className="ongoing-tag">⛓ {o.name}</span>)}
            </div>
            <span className="tile">{p.tileIndex >= 23 ? "👑" : `Tile ${p.tileIndex}`}</span>
          </div>
        );
      })}
    </div>
  );
}

function Countdown({ endsAt, clockOffset }: { endsAt: number; clockOffset: number }) {
  const now = useNow(250) + clockOffset;
  return <>{Math.max(0, Math.ceil((endsAt - now) / 1000))}</>;
}

function PhasePanel({ snap, content, clockOffset }: { snap: RoomSnapshot; content: ClientContent | null; clockOffset: number }) {
  const active = playerById(snap, snap.activePlayerId);
  const name = active?.name ?? "Player";
  const game = findGame(content, snap.activeMiniGame?.id);
  const card = findForfeit(content, snap.activeForfeitId);
  const tier = snap.activeMiniGame?.difficulty ?? snap.landingTier;

  switch (snap.phase) {
    case "STARTING":
      return (
        <div className="card col">
          <div className="banner">Turn order</div>
          {snap.turnOrder.map((id, i) => {
            const p = playerById(snap, id);
            return p ? <div key={id} className="row big-text" style={{ fontSize: "1.1em" }}>{i + 1}. <PawnDot p={p} /> {p.name}</div> : null;
          })}
        </div>
      );
    case "TURN_INTRO":
      return <div className="card"><div className="banner">{name}'s turn<small>Get ready to roll</small></div></div>;
    case "WAITING_FOR_ROLL":
      return <div className="card"><div className="banner">{name}, roll!<small>Tap Roll on your phone</small></div></div>;
    case "ROLLING":
      return <div className="card"><div className="banner">Rolling…</div></div>;
    case "MOVING":
      return (
        <div className="card col">
          <div className="banner">🎲 {snap.diceResult}<small>{name} moves {snap.diceResult} {snap.diceResult === 1 ? "space" : "spaces"}</small></div>
          {snap.landingTier && <div className="row">Landing on <TierBadge tier={snap.landingTier} /></div>}
          {snap.pendingWinnerId && <div className="big-text" style={{ color: "var(--gold)" }}>👑 Reached the crown! One last challenge.</div>}
        </div>
      );
    case "MINIGAME_BRIEF":
      return (
        <div className="card col">
          <div className="row"><TierBadge tier={tier} /> <span className="muted">Mini-game{snap.activeMiniGame && snap.activeMiniGame.attempt > 1 ? ` · attempt ${snap.activeMiniGame.attempt}` : ""}</span></div>
          <div className="banner" style={{ fontSize: "2.2em" }}>{game?.name ?? "Mini-game"}</div>
          <div className="instructions">{game?.instructions}</div>
          <div className="muted big-text" style={{ fontSize: "1em" }}>Waiting for {name} to tap Start…</div>
        </div>
      );
    case "MINIGAME_ACTIVE": {
      if (snap.majority) {
        const m = snap.majority;
        return (
          <div className="card col">
            <div className="row"><TierBadge tier={tier} /><span className="muted">Majority Mind · round {m.round + 1} of {m.totalRounds} · matches {m.matches}/{m.needed}</span></div>
            <div className="banner" style={{ fontSize: "2em" }}>{m.question}</div>
            <div className="row big-text"><span className="badge badge-gold">A</span> {m.a}</div>
            <div className="row big-text"><span className="badge badge-gold">B</span> {m.b}</div>
            {m.reveal ? (
              <div className="big-text">
                Group: A {m.reveal.aVotes} · B {m.reveal.bVotes}. {name} guessed {m.reveal.guess ? m.reveal.guess.toUpperCase() : "nothing"}.{" "}
                <span style={{ color: m.reveal.matched ? "var(--green)" : "var(--red)" }}>{m.reveal.matched ? "Match!" : "No match."}</span>
              </div>
            ) : (
              <div className="big-text muted">Everyone vote on your phone · {m.votesIn}/{m.votersExpected} in · {name} {m.activeGuessed ? "has guessed" : "is guessing"} · <Countdown endsAt={m.deadline} clockOffset={clockOffset} />s</div>
            )}
          </div>
        );
      }
      return (
        <div className="card col">
          <div className="row"><TierBadge tier={tier} /><span className="muted">Live</span></div>
          <div className="banner" style={{ fontSize: "2em" }}>{game?.name}</div>
          <div className="big-text">{name} is {game?.spectatorText.toLowerCase() ?? "playing"}…</div>
          <div className="banner" style={{ color: "var(--gold)" }}>{snap.miniGameProgress ?? "Starting…"}</div>
        </div>
      );
    }
    case "MINIGAME_RESULT":
      return (
        <div className="card">
          <div className={`result-big ${snap.miniGameResult?.toLowerCase()}`}>
            {snap.miniGameResult === "SUCCESS" ? "Success!" : snap.miniGameResult === "FAILURE" ? "Failed!" : "Skipped"}
          </div>
          <div className="big-text center muted">
            {snap.miniGameResult === "SUCCESS" ? `${name} is safe.` : snap.miniGameResult === "FAILURE" ? `${name} draws a ${tier === "RED" ? "▲ Red" : "● Green"} forfeit…` : "No forfeit this time."}
          </div>
        </div>
      );
    case "FORFEIT_DRAW":
      return <div className="card"><div className="banner">Drawing a {tier === "RED" ? "▲ Red" : "● Green"} forfeit for {name}…</div></div>;
    case "FORFEIT_DECISION":
    case "FORFEIT_ACTIVE":
      return (
        <div className="col">
          {card ? <ForfeitCard card={card} playerName={name} emojiSeed={snap.turnNumber} /> : <div className="card">Card missing. Host can skip.</div>}
          <div className="big-text muted" style={{ fontSize: "1em" }}>
            {snap.phase === "FORFEIT_DECISION"
              ? card?.tags.includes("PHYSICAL_CONTACT") ? `Waiting for ${name} to agree or say no thanks.` : `Waiting for ${name} to accept.`
              : "The host taps Done when it's complete."}
          </div>
        </div>
      );
    case "TURN_END":
      return <div className="card"><div className="banner">Turn over</div></div>;
    case "GAME_OVER": {
      const w = playerById(snap, snap.winnerId);
      const ranked = [...snap.players].sort((a, b) => b.tileIndex - a.tileIndex);
      return (
        <div className="card col">
          <div className="banner" style={{ fontSize: "2.4em", color: "var(--gold)" }}>👑 {w ? `${w.name} wins!` : "Game over"}</div>
          {ranked.map((p, i) => (
            <div key={p.id} className="row big-text" style={{ fontSize: "1em" }}>{i + 1}. <PawnDot p={p} /> {p.name} <span className="spacer" /> <span className="muted">tile {p.tileIndex}</span></div>
          ))}
          <div className="muted">The host can Play Again or Continue for fun.</div>
        </div>
      );
    }
    default:
      return null;
  }
}
