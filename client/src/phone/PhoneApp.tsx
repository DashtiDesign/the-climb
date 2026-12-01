import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { PAWN_COLORS, type PawnColorId, type RoomSnapshot } from "../../../shared/game-events";
import { emitAck, makeIntentId, useNow, useRoomConnection, type RoomConnection } from "../network/socket";
import { session } from "../state/session";
import { findForfeit, findGame, useContent, type ClientContent } from "../state/content";
import { prefersReducedMotion } from "../state/session";
import { sfx, unlockAudioOnGesture } from "../state/audio";
import { ART, Art, ForfeitCard, GameIcon, PawnDot, TierBadge, animalName, colorHex, playerById } from "../components/common";
import { MiniGameRunner } from "../minigames/Runner";
import { HostPanel } from "./HostPanel";

type Mode = "restoring" | "join" | "room" | "lost";

export function PhoneApp({ initialCode }: { initialCode: string }) {
  return <div className="phone-bg"><PhoneInner initialCode={initialCode} /></div>;
}

function PhoneInner({ initialCode }: { initialCode: string }) {
  const [mode, setMode] = useState<Mode>(session.getPlayer() ? "restoring" : "join");
  const [me, setMe] = useState<string | null>(session.getPlayer()?.playerId ?? null);
  const [lostReason, setLostReason] = useState("");
  const content = useContent();

  useEffect(unlockAudioOnGesture, []);

  const conn = useRoomConnection(async (socket: Socket) => {
    const saved = session.getPlayer();
    if (!saved) return;
    const r = await emitAck<{ playerId: string }>(socket, "room:rejoin", saved);
    if (r.ok) {
      setMe(saved.playerId);
      setMode("room");
    } else {
      setLostReason(r.error);
      setMode("lost");
    }
  });

  const onJoined = (roomCode: string, playerId: string, token: string) => {
    session.setPlayer({ roomCode, playerId, token });
    setMe(playerId);
    setMode("room");
  };

  if (mode === "restoring")
    return (
      <div className="phone"><div className="phone-main center"><div className="card"><h2>Reconnecting…</h2><p className="lead">Restoring your climber.</p></div></div></div>
    );

  if (mode === "lost")
    return (
      <div className="phone">
        <div className="phone-main">
          <h2>Couldn't restore your player</h2>
          <p className="lead">{lostReason}</p>
          <button className="btn btn-primary btn-huge" onClick={() => { const code = session.getPlayer()?.roomCode ?? initialCode; session.setPlayer(null); setMode("join"); history.replaceState(null, "", `/join/${code}`); }}>
            Rejoin as new player
          </button>
          <p className="muted">Tell the host. They can remove your old pawn.</p>
        </div>
      </div>
    );

  if (mode === "join" || !conn.snapshot || !me)
    return <JoinForm socket={conn.socket} connected={conn.status === "connected"} initialCode={session.getPlayer()?.roomCode ?? initialCode} onJoined={onJoined} />;

  return <InRoom conn={conn} me={me} content={content} onLeave={() => { session.setPlayer(null); setMode("join"); }} />;
}

// ------------------------------------------------------------------------- join

function JoinForm({ socket, connected, initialCode, onJoined }: { socket: Socket; connected: boolean; initialCode: string; onJoined: (code: string, id: string, token: string) => void }) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [name, setName] = useState(() => {
    try { return localStorage.getItem("climb.name") ?? ""; } catch { return ""; }
  });
  const [color, setColor] = useState<PawnColorId | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshColors = useCallback(async () => {
    if (code.length !== 4 || !connected) return;
    const r = await emitAck<{ taken: string[]; phase: string }>(socket, "room:colors", { roomCode: code });
    if (!r.ok) { setRoomError(r.error); setTaken([]); return; }
    setRoomError(r.data!.phase !== "LOBBY" ? "This game has already started. Wait for the next one." : null);
    setTaken(r.data!.taken);
    if (color && r.data!.taken.includes(color)) setColor(null);
  }, [code, connected, socket, color]);

  useEffect(() => {
    refreshColors();
    const t = setInterval(refreshColors, 3000);
    return () => clearInterval(t);
  }, [refreshColors]);

  const join = async () => {
    setError(null);
    if (!color) return setError("Pick a pawn colour.");
    setBusy(true);
    const r = await emitAck<{ roomCode: string; playerId: string; token: string }>(socket, "room:join", { roomCode: code, name, color });
    setBusy(false);
    if (!r.ok) { setError(r.error); refreshColors(); return; }
    try { localStorage.setItem("climb.name", name.trim()); } catch { /* ignore */ }
    onJoined(r.data!.roomCode, r.data!.playerId, r.data!.token);
  };

  const nameOk = name.trim().length >= 1 && name.trim().length <= 16;
  const [codeFocus, setCodeFocus] = useState(false);
  const picked = PAWN_COLORS.find((c) => c.id === color);
  return (
    <div className="phone">
      <Art src={ART.hero} className="hero-img" alt="" />
      <div className="phone-main" style={{ justifyContent: "flex-start", marginTop: -54 }}>
        <Art src={ART.logo} className="logo-img" alt="The Climb" fallback={<h1 className="title-text">The Climb</h1>} />
        <div className="card col">
          <div className="row"><h2>Join the game</h2><span className="spacer" /><span className={`conn ${connected ? "" : "bad"}`} style={{ fontSize: 13 }}>{connected ? "Online" : "Connecting"}</span></div>
          <div className="field">Room code on the TV
            <div className="code-boxes">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`box ${codeFocus && i === Math.min(code.length, 3) ? "focus" : ""}`}>{code[i] ?? ""}</div>
              ))}
              <input aria-label="Room code" inputMode="text" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={4} value={code}
                onFocus={() => setCodeFocus(true)} onBlur={() => setCodeFocus(false)}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))} />
            </div>
          </div>
          {roomError && code.length === 4 && <div className="error">{roomError}</div>}
          <label className="field">Your name
            <input maxLength={16} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder="1 to 16 characters" />
          </label>
        </div>
        <div className="card col">
          <div className="row"><h2>Pick your climber</h2><span className="spacer" />{picked && <span className="badge badge-ink">{picked.animal}</span>}</div>
          <div className="color-grid">
            {PAWN_COLORS.map((c) => (
              <button key={c.id} className="color-opt" style={{ ["--c" as string]: c.hex }} aria-pressed={color === c.id} aria-label={`${c.name} ${c.animal}${taken.includes(c.id) ? " (taken)" : ""}`} disabled={taken.includes(c.id)} onClick={() => setColor(c.id)}>
                <Art src={ART.pawn(c.id)} alt="" />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </div>
        {error && <div className="error">{error}</div>}
        <button className="btn btn-primary btn-huge" disabled={busy || !connected || code.length !== 4 || !nameOk || !color || !!roomError} onClick={join}>
          {busy ? "Joining…" : "Join"}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------- in room

function InRoom({ conn, me, content, onLeave }: { conn: RoomConnection; me: string; content: ClientContent | null; onLeave: () => void }) {
  const snap = conn.snapshot!;
  const self = playerById(snap, me);
  const isHost = snap.hostPlayerId === me;
  const [tab, setTab] = useState<"game" | "host">("game");
  const [menu, setMenu] = useState(false);
  const reducedMotion = snap.settings.reducedMotion || prefersReducedMotion();

  // Buzz and chime when it becomes my turn.
  const lastTurn = useRef(0);
  useEffect(() => {
    if (snap.activePlayerId === me && snap.turnNumber !== lastTurn.current && snap.phase === "TURN_INTRO") {
      lastTurn.current = snap.turnNumber;
      setTab("game"); // the host must not miss their own Roll button
      sfx.turn();
      try { navigator.vibrate?.(200); } catch { /* ignore */ }
    }
  }, [snap.activePlayerId, snap.turnNumber, snap.phase]);

  useEffect(() => { if (!isHost) setTab("game"); }, [isHost]);

  if (!self)
    return (
      <div className="phone"><div className="phone-main">
        <h2>You were removed from this room</h2>
        <button className="btn btn-primary btn-huge" onClick={onLeave}>Join again</button>
      </div></div>
    );

  return (
    <div className={`phone ${snap.settings.highContrast ? "high-contrast" : ""} ${reducedMotion ? "reduced-motion" : ""}`}>
      <div className="phone-top">
        <PawnDot p={self} />
        <b>{self.name}</b>{isHost && <span className="badge badge-gold">👑 Host</span>}
        <div className="spacer" />
        <span className={`conn ${conn.status === "connected" ? "" : "bad"}`}>{snap.roomCode}</span>
        <button className="btn btn-sm" style={{ marginBottom: 4 }} onClick={() => setMenu(true)} aria-label="menu">☰</button>
      </div>
      {isHost && (
        <div className="tabs">
          <button className="btn" aria-pressed={tab === "game"} onClick={() => setTab("game")}>My game{snap.activePlayerId === me && tab !== "game" ? " ●" : ""}</button>
          <button className="btn" aria-pressed={tab === "host"} onClick={() => setTab("host")}>
            Host controls{snap.pauseRequestedBy ? " ●" : ""}
          </button>
        </div>
      )}
      {conn.status !== "connected" && <div className="error">Connection lost. Reconnecting…</div>}
      {conn.lastError && conn.status === "connected" && <ErrorToast key={conn.lastError + snap.revision} text={conn.lastError} />}

      {tab === "host" && isHost ? (
        <HostPanel conn={conn} me={me} content={content} />
      ) : (
        <GameView conn={conn} me={me} content={content} reducedMotion={reducedMotion} />
      )}

      {isHost && tab === "game" && <HostQuickBar conn={conn} me={me} />}

      {menu && (
        <div className="menu-sheet" role="dialog" aria-label="menu">
          <div className="row"><b>Room {snap.roomCode}</b><div className="spacer" /><button className="btn btn-sm" onClick={() => setMenu(false)}>Close</button></div>
          <p className="muted" style={{ margin: 0 }}>If you lose connection, reopen the same link. You keep your pawn.</p>
          {!isHost && (
            <button className="btn btn-block" onClick={() => { conn.send("player:request-pause"); setMenu(false); }}>
              ✋ Ask the host to pause
            </button>
          )}
          <button className="btn btn-block btn-ghost" onClick={() => { if (confirm("Leave this device's player? You can rejoin as a new player.")) { setMenu(false); onLeave(); } }}>
            Leave on this phone
          </button>
        </div>
      )}
    </div>
  );
}

function ErrorToast({ text }: { text: string }) {
  const [show, setShow] = useState(true);
  useEffect(() => { const t = setTimeout(() => setShow(false), 3500); return () => clearTimeout(t); }, []);
  return show ? <div className="error">{text}</div> : null;
}

/** Host shortcuts on the game tab, so the host never has to switch tabs mid-turn. */
function HostQuickBar({ conn, me }: { conn: RoomConnection; me: string }) {
  const s = conn.snapshot!;
  const buttons: Array<[string, () => void, string?]> = [];
  if (s.paused) buttons.push(["▶ Resume", () => conn.send("host:resume"), "btn-green"]);
  if (s.phase === "FORFEIT_ACTIVE" || s.phase === "FORFEIT_DECISION") buttons.push(["✓ Forfeit done", () => conn.send("host:complete-forfeit"), "btn-green"]);
  if (s.phase === "GAME_OVER") buttons.push(["Play again", () => conn.send("host:play-again"), "btn-primary"]);
  if (s.pauseRequestedBy && !s.paused) buttons.push([`⏸ ${playerById(s, s.pauseRequestedBy)?.name ?? "Someone"} asked to pause`, () => conn.send("host:pause"), "btn-primary"]);
  if (s.phase === "LOBBY") {
    const ready = s.players.filter((p) => p.ready).length;
    buttons.push([ready >= s.minPlayers ? "Start game" : `Start (need ${s.minPlayers} ready)`, () => conn.send("game:start"), "btn-primary"]);
  }
  if (!buttons.length) return null;
  return (
    <div className="col" style={{ gap: 8 }}>
      {buttons.map(([label, fn, cls]) => (
        <button key={label} className={`btn btn-block ${cls ?? ""}`} onClick={fn}>{label}</button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------------- game view

function GameView({ conn, me, content, reducedMotion }: { conn: RoomConnection; me: string; content: ClientContent | null; reducedMotion: boolean }) {
  const s = conn.snapshot!;
  const self = playerById(s, me)!;
  const isActive = s.activePlayerId === me;
  const active = playerById(s, s.activePlayerId);
  const myOngoing = s.ongoingForfeits.filter((o) => o.playerId === me);

  const reminder = myOngoing.length > 0 && (
    <div className="reminder">⛓ Still on you until your next turn: {myOngoing.map((o) => findForfeit(content, o.forfeitId)?.task ?? o.name).join(" · ")}</div>
  );

  if (s.paused)
    return <div className="phone-main center"><div className="card"><h1>Paused</h1><p className="lead">Waiting for the host to resume.</p></div></div>;

  if (s.phase === "LOBBY") return <LobbyView conn={conn} me={me} />;

  if (s.phase === "GAME_OVER") {
    const w = playerById(s, s.winnerId);
    return (
      <div className="phone-main center">
        <Art src={ART.trophy} className="panel-art" style={{ width: 180 }} />
        {w && <div style={{ display: "flex", justifyContent: "center" }}><PawnDot p={w} size="xl" /></div>}
        <h1>{s.winnerId === me ? "You win!" : w ? `${w.name} wins!` : "Game over"}</h1>
        <p className="lead">You finished on tile {self.tileIndex}.</p>
        <p className="muted">Waiting for the host to start another game.</p>
      </div>
    );
  }

  if (isActive) return <><ActiveTurn conn={conn} me={me} content={content} reducedMotion={reducedMotion} />{reminder}</>;

  // Not my turn
  const game = findGame(content, s.activeMiniGame?.id);
  return (
    <div className="phone-main">
      {s.majority && s.phase === "MINIGAME_ACTIVE" ? (
        <VoteCard conn={conn} />
      ) : (
        <div className="card status-card col">
          <div className="row" style={{ justifyContent: "center" }}>{active && <PawnDot p={active} />}<span className="big">{active ? `${active.name}'s turn` : "Next turn"}</span></div>
          <div className="lead">{watchingText(s, game?.name, findForfeit(content, s.activeForfeitId)?.name)}</div>
        </div>
      )}
      <div className="card row">
        <PawnDot p={self} /><span>You are on tile <b>{self.tileIndex}</b> of 23</span>
        <span className="spacer" /><span className="muted">{tileLabel(s, self.tileIndex)}</span>
      </div>
      {reminder}
    </div>
  );
}

function tileLabel(s: RoomSnapshot, i: number) {
  const t = s.board[i];
  return t === "RED" ? "▲ Red tile" : t === "GREEN" ? "● Green tile" : t === "FINISH" ? "👑 Finish" : "Start";
}

function watchingText(s: RoomSnapshot, gameName?: string, forfeitName?: string) {
  switch (s.phase) {
    case "STARTING": return "Shuffling turn order. Watch the big screen.";
    case "TURN_INTRO":
    case "WAITING_FOR_ROLL": return "Waiting for them to roll.";
    case "ROLLING": return "Rolling…";
    case "MOVING": return `Rolled a ${s.diceResult}. Moving.`;
    case "MINIGAME_BRIEF": return `Up next: ${gameName ?? "a mini-game"}.`;
    case "MINIGAME_ACTIVE": return `Playing ${gameName ?? "a mini-game"}. ${s.miniGameProgress ?? ""}`;
    case "MINIGAME_RESULT": return s.miniGameResult === "SUCCESS" ? "They made it!" : s.miniGameResult === "FAILURE" ? "They failed. Forfeit incoming." : "Skipped.";
    case "FORFEIT_DRAW":
    case "FORFEIT_DECISION":
    case "FORFEIT_ACTIVE": return `Forfeit: ${forfeitName ?? "…"}. Read it on the big screen.`;
    case "TURN_END": return "Turn over.";
    default: return "";
  }
}

function LobbyView({ conn, me }: { conn: RoomConnection; me: string }) {
  const s = conn.snapshot!;
  const self = playerById(s, me)!;
  const host = playerById(s, s.hostPlayerId);
  return (
    <div className="phone-main">
      <div className="card col center" style={{ alignItems: "center" }}>
        <PawnDot p={self} size="xl" />
        <h1>You're in, {self.name}!</h1>
        <p className="lead">You're the {animalName(self.color)}. Find yourself on the big screen, then tap Ready.</p>
      </div>
      <button className={`btn btn-huge ${self.ready ? "btn-green" : "btn-primary"}`} onClick={() => conn.send("player:ready", { ready: !self.ready })}>
        {self.ready ? "✓ Ready" : "Tap when ready"}
      </button>
      <div className="card col" style={{ gap: 8 }}>
        {s.players.map((p) => (
          <div key={p.id} className="row"><PawnDot p={p} /> {p.name}{p.id === s.hostPlayerId ? " 👑" : ""}<span className="spacer" />{p.ready ? <span className="badge badge-green">✓ Ready</span> : <span className="muted">not ready</span>}</div>
        ))}
      </div>
      <p className="muted center">{s.hostPlayerId === me ? "You're the host. Start the game when everyone is Ready." : `${host?.name ?? "The host"} starts the game.`}</p>
    </div>
  );
}

// ------------------------------------------------------------------------- active turn

function ActiveTurn({ conn, me, content, reducedMotion }: { conn: RoomConnection; me: string; content: ClientContent | null; reducedMotion: boolean }) {
  const s = conn.snapshot!;
  const [rollBusy, setRollBusy] = useState(false);
  const [practice, setPractice] = useState(false);
  const [startedAttempt, setStartedAttempt] = useState<number | null>(null);
  const game = findGame(content, s.activeMiniGame?.id);
  const card = findForfeit(content, s.activeForfeitId);
  const attempt = s.activeMiniGame?.attempt ?? 0;

  useEffect(() => { if (s.phase !== "WAITING_FOR_ROLL") setRollBusy(false); }, [s.phase]);
  useEffect(() => { if (s.phase !== "MINIGAME_BRIEF") setPractice(false); }, [s.phase]);

  const sendResult = useCallback(async (outcome: "SUCCESS" | "FAILURE" | "VOID", detail?: string) => {
    // Retry through brief Wi-Fi drops; the server rejects stale attempts so retries are safe.
    const intentId = makeIntentId();
    for (let i = 0; i < 20; i++) {
      const r = await conn.send("minigame:result", { outcome, detail, attempt, intentId });
      if (r.ok || !/connect|response/i.test(r.error)) return;
      await new Promise((res) => setTimeout(res, 1000));
    }
  }, [conn, attempt]);

  const sendProgress = useCallback((text: string) => { conn.send("minigame:input", { progress: text }); }, [conn]);

  switch (s.phase) {
    case "TURN_INTRO":
      return <div className="phone-main center"><div className="card col" style={{ alignItems: "center" }}><PawnDot p={playerById(s, me)!} size="xl" /><h1>Your turn!</h1><p className="lead">Get ready to roll.</p></div></div>;
    case "WAITING_FOR_ROLL":
      return (
        <div className="phone-main">
          <h1 className="title-text center" style={{ fontSize: 44 }}>Your turn!</h1>
          <button className="btn btn-primary btn-huge" style={{ minHeight: 220, fontSize: 48, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4 }} disabled={rollBusy} onClick={async () => { setRollBusy(true); sfx.dice(); const r = await conn.send("turn:roll"); if (!r.ok) setRollBusy(false); }}>
            <Art src={ART.die} alt="" style={{ width: 110, height: 110, objectFit: "contain" }} fallback="🎲" />
            Roll
          </button>
        </div>
      );
    case "ROLLING":
      return <div className="phone-main center"><div className="card col" style={{ alignItems: "center" }}><Art src={ART.die} alt="" className="card-back" style={{ width: 120 }} /><h1>Rolling…</h1><p className="lead">Watch the big screen.</p></div></div>;
    case "MOVING":
      return <div className="phone-main center"><div className="card col" style={{ alignItems: "center" }}><Art src={ART.die} alt="" style={{ width: 96 }} /><h1 style={{ fontSize: 64 }}>{s.diceResult}</h1><p className="lead">Moving {s.diceResult} {s.diceResult === 1 ? "space" : "spaces"}. {s.landingTier && <>Landing on <TierBadge tier={s.landingTier} /></>}</p></div></div>;
    case "MINIGAME_BRIEF":
      if (!game) return <div className="phone-main center"><p className="lead">Loading game…</p></div>;
      if (practice)
        return <MiniGameRunner key={`practice-${attempt}`} def={game} difficulty={s.activeMiniGame!.difficulty} practice reducedMotion={reducedMotion} onFinish={() => setPractice(false)} />;
      return (
        <div className="phone-main">
          <div className="card col" style={{ alignItems: "center", textAlign: "center" }}>
            <GameIcon id={game.id} className="panel-art" />
            <div className="row"><TierBadge tier={s.activeMiniGame!.difficulty} />{attempt > 1 && <span className="badge badge-ink">Attempt {attempt}</span>}</div>
            <h1>{game.name}</h1>
            <p style={{ fontSize: 21, margin: 0 }}>{game.instructions}</p>
            <p className="muted" style={{ margin: 0 }}>Tip: {game.practiceHint}</p>
          </div>
          {s.notice && <div className="reminder">{s.notice}</div>}
          <button className="btn btn-green btn-huge" onClick={async () => { setStartedAttempt(attempt); const r = await conn.send("minigame:start"); if (!r.ok) setStartedAttempt(null); }}>
            Start
          </button>
          <button className="btn btn-block" onClick={() => setPractice(true)}>Practice first (doesn't count)</button>
        </div>
      );
    case "MINIGAME_ACTIVE":
      if (s.majority) return <MajorityGuess conn={conn} />;
      if (game && startedAttempt === attempt)
        return (
          <MiniGameRunner key={`live-${attempt}`} def={game} difficulty={s.activeMiniGame!.difficulty} practice={false} reducedMotion={reducedMotion} onProgress={sendProgress} onFinish={sendResult} />
        );
      return <div className="phone-main center"><h2>Mini-game in progress</h2><p className="lead">If it froze, ask the host to tap Retry.</p></div>;
    case "MINIGAME_RESULT":
      return (
        <div className="phone-main center">
          <div className="card col" style={{ alignItems: "center" }}>
            <GameIcon id={s.activeMiniGame?.id} className="panel-art" />
            <div className={`result-big pop-in ${s.miniGameResult?.toLowerCase()}`}>{s.miniGameResult === "SUCCESS" ? "Safe!" : s.miniGameResult === "FAILURE" ? "Failed!" : "Skipped"}</div>
            <p className="lead">{s.miniGameResult === "FAILURE" ? "Drawing your forfeit…" : "No forfeit."}</p>
          </div>
        </div>
      );
    case "FORFEIT_DRAW":
      return <div className="phone-main center"><div className="card col" style={{ alignItems: "center" }}><Art src={ART.cardBack(s.activeMiniGame?.difficulty === "RED" ? "RED" : "GREEN")} className="card-back" /><h1>Drawing a card…</h1></div></div>;
    case "FORFEIT_DECISION": {
      if (!card) return <div className="phone-main center"><p className="lead">Loading card…</p></div>;
      const consent = card.tags.includes("PHYSICAL_CONTACT");
      return (
        <div className="phone-main">
          <ForfeitCard card={card} compact playerName="You" emojiSeed={s.turnNumber} />
          {s.notice && <div className="reminder">{s.notice}</div>}
          {consent ? (
            <>
              <button className="btn btn-green btn-huge" onClick={() => conn.send("forfeit:accept", { accept: true })}>I agree</button>
              <button className="btn btn-block btn-huge" style={{ fontSize: 24, minHeight: 72 }} onClick={() => conn.send("forfeit:accept", { accept: false })}>No thanks, draw another</button>
            </>
          ) : (
            <button className="btn btn-primary btn-huge" onClick={() => conn.send("forfeit:accept", { accept: true })}>Accept</button>
          )}
          <p className="muted center">Not comfortable? Ask the host to skip it.</p>
        </div>
      );
    }
    case "FORFEIT_ACTIVE":
      return (
        <div className="phone-main">
          {card && <ForfeitCard card={card} compact playerName="You" emojiSeed={s.turnNumber} />}
          <p className="lead center">Go for it! The host taps Done when you're finished.</p>
        </div>
      );
    case "TURN_END":
      return <div className="phone-main center"><h2>Turn over</h2></div>;
    default:
      return null;
  }
}

// ------------------------------------------------------------------------- majority mind

function MajorityGuess({ conn }: { conn: RoomConnection }) {
  const m = conn.snapshot!.majority!;
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [m.round]);
  const now = useNow(250) + conn.clockOffset;
  if (m.reveal)
    return (
      <div className="phone-main center">
        <h2>{m.reveal.matched ? "Match!" : "No match"}</h2>
        <p className="lead">Group: {m.a} {m.reveal.aVotes} · {m.b} {m.reveal.bVotes}</p>
        <p className="muted">Matches {m.matches} of {m.needed} needed</p>
      </div>
    );
  return (
    <div className="phone-main">
      <div className="row"><GameIcon id="majority_mind" className="game-icon" /><span className="muted">Majority Mind · round {m.round + 1}/{m.totalRounds} · {Math.max(0, Math.ceil((m.deadline - now) / 1000))}s</span></div>
      <h2>What will the group pick?</h2>
      <p style={{ fontSize: 26, margin: 0 }}>{m.question}</p>
      <div className="vote-btns">
        {(["a", "b"] as const).map((k) => (
          <button key={k} className={`btn ${pick === k ? "picked" : ""}`} onClick={() => { setPick(k); conn.send("minigame:input", { vote: k }); }}>
            {pick === k ? "✓ " : ""}{k === "a" ? m.a : m.b}
          </button>
        ))}
      </div>
      <p className="muted center">{m.votesIn}/{m.votersExpected} votes in</p>
    </div>
  );
}

function VoteCard({ conn }: { conn: RoomConnection }) {
  const s = conn.snapshot!;
  const m = s.majority!;
  const active = playerById(s, s.activePlayerId);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [m.round]);
  const now = useNow(250) + conn.clockOffset;
  if (m.reveal) return <div className="card center"><h2>{m.reveal.matched ? `${active?.name} matched you!` : `${active?.name} missed`}</h2><p className="lead">{m.a} {m.reveal.aVotes} · {m.b} {m.reveal.bVotes}</p></div>;
  return (
    <div className="card col">
      <div className="muted">Vote! {Math.max(0, Math.ceil((m.deadline - now) / 1000))}s · {active?.name} is guessing the majority</div>
      <h2>{m.question}</h2>
      <div className="vote-btns">
        {(["a", "b"] as const).map((k) => (
          <button key={k} className={`btn ${pick === k ? "picked" : ""}`} onClick={() => { setPick(k); conn.send("minigame:input", { vote: k }); }}>
            {pick === k ? "✓ " : ""}{k === "a" ? m.a : m.b}
          </button>
        ))}
      </div>
      <p className="muted">Pick your honest answer. You can change it until time runs out.</p>
    </div>
  );
}

