import { useEffect, useRef, useState } from "react";
import { BIOMES } from "../../../shared/board";
import { DEFAULT_VOLUME, STEP_DELTA, type Phase, type RoomSnapshot, type Team } from "../../../shared/game-events";
import { WorldStage, type RendererStatus } from "../components/WorldStage";
import { Confetti } from "../components/Board2D";
import { ART, Art, Die, PawnDot } from "../components/common";
import { useSocialRoom } from "../network/social";
import { setMuted, setVolume, sfx, startBiomeAmbience } from "../state/audio";
import { ChallengePanel } from "./ChallengePanel";
import { Difficulty, TIERS } from "./Difficulty";
import { ForfeitPanel } from "./ForfeitPanel";
import "./screen.css";

const labels: Record<Phase, string> = {
  LOBBY: "Team setup", WAITING_FOR_ROLL: "Physical roll", ROLL_ACCEPTED: "Roll entered",
  DICE_MOVEMENT: "On the move", CHALLENGE_BRIEF: "Challenge brief", CHALLENGE_ACTIVE: "Challenge",
  CHALLENGE_RESULT: "Result", SCORE_MOVEMENT: "Score movement", FORFEIT_DRAW: "Forfeit draw",
  FORFEIT_ACTIVE: "Forfeit", TURN_END: "Turn complete", GAME_OVER: "Final standings",
};

function Standings({ snap, setup = false }: { snap: RoomSnapshot; setup?: boolean }) {
  const teams = snap.turnOrder.map(id => snap.teams.find(team => team.id === id)).filter((team): team is Team => !!team);
  // Team creation order is available before the host starts a fresh race.
  const roster = teams.length ? teams : [...snap.teams];
  if (!setup) roster.sort((a, b) => b.tileIndex - a.tileIndex);
  return <section className={`show-card show-standings ${snap.phase === "GAME_OVER" ? "final" : ""} ${setup && roster.length > 4 ? "many" : ""} ${!setup && roster.length > 5 ? "compact" : ""}`}>
    <h2>{setup ? "Turn order" : "Standings"}</h2>
    {roster.length ? <ol>{roster.map((team, i) => <li key={team.id} className={team.id === (snap.phase === "GAME_OVER" ? snap.winnerId : snap.activeTeamId) && !setup ? "current" : ""}>
      <span className="show-place">{setup ? i + 1 : roster.findIndex(t => t.tileIndex === team.tileIndex) + 1}</span>
      <PawnDot p={team} /><span className="show-team-name">{team.name}
        {snap.reminders.filter(r => r.teamId === team.id).map(r => <small key={r.id}>{r.nominee} · {r.name}</small>)}
      </span>
      {!setup && <b className="show-position">{team.tileIndex === snap.board.finishIndex ? "Finish" : team.tileIndex === 0 ? "Start" : `Tile ${team.tileIndex}`}</b>}
    </li>)}</ol> : <p>The host adds teams on the controller.</p>}
  </section>;
}

function PairHost({ url, localUrl }: { url: string | null; localUrl: string | null }) {
  const [qr, setQr] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    // Loaded on demand: the QR encoder is only needed until the host pairs.
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(url, { margin: 4, width: 480, errorCorrectionLevel: "M" }))
      .then(src => { if (current) setQr({ url, src }); }).catch(() => {});
    return () => { current = false; };
  }, [url]);
  return <section className="show-card show-pair">
    <h1>Pair the host phone</h1>
    <p>The host scans this on the same Wi-Fi. Nobody else needs a phone.</p>
    {qr && qr.url === url && <img className="show-qr" src={qr.src} alt="Scan to pair the host controller" />}
    {localUrl && <a className="btn btn-primary" href={localUrl} target="_blank" rel="noopener noreferrer">Open host on this laptop</a>}
  </section>;
}

function RollPanel({ snap, active }: { snap: RoomSnapshot; active?: Team }) {
  const waiting = snap.phase === "WAITING_FOR_ROLL";
  return <section className="show-card show-roll">
    <div className="show-row">
      {waiting ? <Art src={ART.die} className="show-die-art" /> : snap.diceResult !== null && <Die value={snap.diceResult} />}
      <div>
        <h1>{waiting ? "Roll the die!" : `Rolled a ${snap.diceResult}`}</h1>
        <p>{waiting ? <><b>{active?.name ?? "The team"}</b>, throw the die. The host enters your number.</> :
          snap.landingIndex === null ? "Roll locked in." : `${active?.name ?? "The team"} moves to tile ${snap.landingIndex}.`}</p>
      </div>
    </div>
    {!waiting && snap.landingTier && <Difficulty tier={snap.landingTier} />}
  </section>;
}

function ResultPanel({ snap }: { snap: RoomSnapshot }) {
  const steps = snap.landingTier ? STEP_DELTA[snap.landingTier] : 0;
  const success = snap.outcome === "SUCCESS";
  const skipped = snap.outcome === "VOID";
  const movement = snap.phase === "SCORE_MOVEMENT" && snap.lastMove?.kind === "SCORE" ? snap.lastMove : null;
  const tier = snap.landingTier ? snap.landingTier.charAt(0) + snap.landingTier.slice(1).toLowerCase() : "";
  return <section className={`show-card show-result-card ${skipped ? "void" : success ? "pass" : "fail"}`}>
    {snap.landingTier && <Difficulty tier={snap.landingTier} />}
    <h1 className="show-result">{skipped ? "Challenge skipped" : success ? "Challenge passed!" : "Challenge failed"}</h1>
    {skipped ? <p>No move and no card. Stay on the landing tile.</p> : <>
      <div className="show-move"><i aria-hidden>{success ? "▲" : "▼"}</i>{success ? "Forward" : "Back"} {steps} {steps === 1 ? "space" : "spaces"}</div>
      {movement && <p className="show-move-path">Tile {movement.from} → {movement.to === 0 ? "Start" : movement.to}</p>}
      {!success && <p>Then draw from the {tier} deck.</p>}
    </>}
  </section>;
}

function PhasePanel({ snap, clockOffset, active }: { snap: RoomSnapshot; clockOffset: number; active?: Team }) {
  switch (snap.phase) {
    case "WAITING_FOR_ROLL":
    case "ROLL_ACCEPTED":
    case "DICE_MOVEMENT": return <RollPanel snap={snap} active={active} />;
    case "CHALLENGE_BRIEF":
    case "CHALLENGE_ACTIVE": return snap.challenge && snap.landingTier
      ? <ChallengePanel game={snap.challenge} active={snap.phase === "CHALLENGE_ACTIVE"} tier={snap.landingTier} timer={snap.timer} clockOffset={clockOffset} />
      : <section className="show-card"><h1>Challenge unavailable</h1><p>The host can replace or skip this challenge.</p></section>;
    case "CHALLENGE_RESULT":
    case "SCORE_MOVEMENT": return <ResultPanel snap={snap} />;
    case "FORFEIT_DRAW":
    case "FORFEIT_ACTIVE": return snap.landingTier && <ForfeitPanel tier={snap.landingTier} forfeit={snap.forfeit} />;
    case "TURN_END": {
      const idx = snap.turnOrder.indexOf(snap.activeTeamId ?? "");
      const next = snap.teams.find(t => t.id === snap.turnOrder[(idx + 1) % snap.turnOrder.length]);
      return <section className="show-card show-turn-end"><h1>Turn complete</h1>
        {snap.outcome === "VOID" && <p>Challenge skipped. Stay on tile {active?.tileIndex}.</p>}
        {next && <div className="show-next"><PawnDot p={next} /><div><small>Up next</small><b>{next.name}</b></div></div>}
      </section>;
    }
    case "GAME_OVER": {
      const winner = snap.teams.find(t => t.id === snap.winnerId);
      return <section className="show-card show-winner">
        {winner && <div className="show-winner-art"><Art src={ART.trophy} className="show-trophy" /><PawnDot p={winner} size="lg" /></div>}
        <h1>{winner ? `${winner.name} wins!` : "Game over"}</h1>
        <p>{winner ? "First to the summit!" : "The host ended this race."} The host can start a new one.</p>
      </section>;
    }
    default: return null;
  }
}

const params = new URLSearchParams(window.location.search);
const qualityParam = params.get("quality")?.toUpperCase();
const quality = qualityParam === "LOW" || qualityParam === "HIGH" ? qualityParam : "MEDIUM";
const logWorld = (message: string) => console.warn("[world]", message);

export function ScreenApp() {
  const { snapshot: snap, pairingUrl, localPairingUrl, connected, error, hostOnline, hostPaired, clockOffset } = useSocialRoom("tv");
  const [sound, setSound] = useState(false);
  const [renderer, setRenderer] = useState<RendererStatus>({ mode: "loading", detail: "" });
  const previous = useRef<string | null>(null);
  useEffect(() => setMuted(!sound || !!snap?.settings.muted), [sound, snap?.settings.muted]);
  useEffect(() => setVolume(snap?.settings.volume ?? DEFAULT_VOLUME), [snap?.settings.volume]);
  // One soft cue per scored answer, and a swish when a forfeit card turns over.
  const cueKey = useRef<string | null>(null);
  const cue = snap?.challenge?.cue;
  useEffect(() => {
    const key = cue ? `${snap?.turnNumber}/${snap?.challenge?.id}/${cue.seq}` : null;
    if (key && cueKey.current !== null && key !== cueKey.current) (cue!.kind === "correct" ? sfx.correct : sfx.wrong)();
    cueKey.current = key ?? cueKey.current ?? "";
  }, [cue?.seq, cue?.kind, snap?.challenge?.id, snap?.turnNumber]);
  const cardKey = useRef<string | null | undefined>(undefined);
  const drawn = snap?.forfeit?.card?.id ?? null;
  useEffect(() => {
    if (cardKey.current !== undefined && drawn && drawn !== cardKey.current) sfx.card();
    cardKey.current = drawn;
  }, [drawn]);
  useEffect(() => {
    if (!snap) return;
    const key = [snap.roomCode, snap.turnNumber, snap.phase].join("/");
    if (key === previous.current) return;
    const first = previous.current === null;
    previous.current = key;
    if (first) return;
    if (snap.phase === "WAITING_FOR_ROLL") sfx.turn();
    if (snap.phase === "ROLL_ACCEPTED") sfx.dice();
    if (snap.phase === "CHALLENGE_ACTIVE") sfx.start();
    if (snap.phase === "CHALLENGE_RESULT") {
      if (snap.outcome === "SUCCESS") sfx.success();
      if (snap.outcome === "FAILURE") sfx.failure();
    }
    if (snap.phase === "GAME_OVER" && snap.winnerId) sfx.win();
  }, [snap?.phase, snap?.turnNumber, snap?.roomCode, snap?.outcome, snap?.winnerId]);

  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let mounted = true;
    async function request() {
      if (document.visibilityState !== "visible" || !navigator.wakeLock) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (mounted) lock = next;
        else await next.release();
      } catch { /* TV browser may not provide a wake lock. */ }
    }
    void request();
    document.addEventListener("visibilitychange", request);
    return () => { mounted = false; document.removeEventListener("visibilitychange", request); void lock?.release(); };
  }, []);

  const active = snap?.teams.find(t => t.id === snap.activeTeamId);
  const focusTeam = snap?.phase === "GAME_OVER" ? snap.teams.find(t => t.id === snap.winnerId) ?? active : active;
  const biomeId = snap?.board.positions[focusTeam?.tileIndex ?? 0]?.biome;
  const audioRegion = sound && connected && !snap?.paused && !snap?.settings.muted && snap?.phase !== "LOBBY" ? biomeId : undefined;
  useEffect(() => {
    if (!audioRegion) return;
    let stop = () => {};
    const sync = () => {
      stop();
      stop = document.hidden ? () => {} : startBiomeAmbience(audioRegion);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { stop(); document.removeEventListener("visibilitychange", sync); };
  }, [audioRegion]);

  const logo = <Art src={ART.logo} className="hud-logo" alt="The Climb" fallback={<strong className="hud-pill">The Climb</strong>} />;
  if (!snap) return <main className="tv show-screen show-loading">{logo}<div className="show-card" role="status">{error ?? "Connecting to the game server…"}</div></main>;
  const lobby = snap.phase === "LOBBY";
  const challenge = snap.phase === "CHALLENGE_BRIEF" || snap.phase === "CHALLENGE_ACTIVE";
  const gameOver = snap.phase === "GAME_OVER";
  const forfeitPhase = snap.phase === "FORFEIT_DRAW" || snap.phase === "FORFEIT_ACTIVE";
  const activeBiome = BIOMES.find(b => b.id === biomeId)?.name;
  const classes = ["tv", "show-screen", renderer.mode === "2d" && "show-map", challenge && "with-challenge", snap.settings.reducedMotion && "reduced-motion", snap.settings.highContrast && "high-contrast"].filter(Boolean).join(" ");
  return <main className={classes} data-biome={lobby ? undefined : biomeId}>
    <div className="tv-stage"><WorldStage key={snap.roomCode} snapshot={snap} forceFallback={params.has("2d")}
      quality={quality} connected={connected} onStatus={setRenderer} onLog={logWorld} overview={lobby} /></div>
    <header className="tv-hud">
      {logo}
      <span className="hud-pill">{labels[snap.phase]}</span>
      {active && !lobby && !gameOver && <span className="hud-pill show-active"><PawnDot p={active} />{active.name}</span>}
      <div className="spacer" />
      <span className="hud-pill">{lobby ? `Room ${snap.roomCode}` : `Round ${snap.round}`}</span>
      <button className="hud-pill show-sound" disabled={snap.settings.muted} aria-pressed={sound && !snap.settings.muted}
        onClick={() => { setMuted(sound); setSound(!sound); if (!sound) sfx.tap(); }}>
        {sound && !snap.settings.muted ? "Sound on" : "Sound off"}
      </button>
    </header>
    <div className="show-caption">
      <div>{lobby ? `Six biomes · ${snap.board.finishIndex} spaces` : gameOver ? "The Climb" : `Tile ${active?.tileIndex ?? 0} / ${snap.board.finishIndex}`}</div>
      <h2>{lobby ? "Race to the summit" : activeBiome}</h2>
      {!lobby && !gameOver && <div className="show-legend">{TIERS.map(tier => <Difficulty tier={tier} key={tier} />)}</div>}
    </div>
    <aside className={`show-side ${challenge ? "challenge" : ""} ${forfeitPhase ? "forfeit" : ""}`}>
      {lobby ? <>
        {!hostPaired ? <PairHost url={pairingUrl} localUrl={localPairingUrl} /> : <section className="show-card">
          <div className={`conn ${hostOnline ? "" : "bad"}`}>{hostOnline ? "Host connected" : "Host reconnecting"}</div>
          <h1>Team setup</h1><p>The host is adding teams. The race starts soon.</p>
        </section>}
        {(hostPaired || snap.teams.length > 0) && <Standings snap={snap} setup />}
        <section className="show-card show-rules"><h2>How to win</h2>
          <p>Roll the die and take on the challenge where you land. Pass to climb. Fail to slide back and draw a forfeit. First team to the summit wins.</p>
          <div className="show-legend">{TIERS.map(tier => <Difficulty tier={tier} key={tier} />)}</div>
        </section>
      </> : <>
        <PhasePanel snap={snap} active={active} clockOffset={clockOffset} />
        {!challenge && <Standings snap={snap} />}
      </>}
    </aside>
    {gameOver && snap.winnerId && renderer.mode !== "2d" && !snap.settings.reducedMotion && <Confetti />}
    {!lobby && hostPaired && !hostOnline && <div className="tv-toast" role="status">Host reconnecting</div>}
    {(snap.paused || !connected || error) && <div className="pause-overlay" role="status"><div className="show-card">
      <h1>{!connected ? "Reconnecting…" : error ?? "Paused"}</h1>
      {connected && !error && <p>The host can resume from the controller.</p>}
    </div></div>}
  </main>;
}
