import { useEffect, useRef, useState } from "react";
import { sfx } from "../state/audio";
import type { ChallengeView } from "../../../shared/challenge";
import type { TimerView } from "../../../shared/game-events";
import { STEP_DELTA } from "../../../shared/game-events";
import type { Tier } from "../../../shared/renderer-contract";
import { ART, Art } from "../components/common";
import { Difficulty } from "./Difficulty";

const tierName = (tier: Tier) => tier.charAt(0) + tier.slice(1).toLowerCase();
const spaces = (n: number) => `${n} ${n === 1 ? "space" : "spaces"}`;

/** Countdown ring. Server time drives it; the ring only mirrors the authoritative deadline. */
function ChallengeClock({ timer, clockOffset }: { timer: TimerView; clockOffset: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (timer.status !== "RUNNING") return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, [timer.status, timer.endsAt]);
  const remainingNow = Math.max(0, timer.status === "RUNNING" && timer.endsAt !== null
    ? timer.endsAt - now - clockOffset : timer.remainingMs);
  const secondsNow = Math.ceil(remainingNow / 1000);
  // Soft tick through the last five seconds, then one bell. Nothing on a refresh mid-count.
  const heard = useRef<number | null>(null);
  useEffect(() => {
    const previous = heard.current;
    heard.current = secondsNow;
    if (previous === null || previous === secondsNow || !timer.durationMs) return;
    if (timer.status === "RUNNING" && secondsNow >= 1 && secondsNow <= 5) sfx.tick();
    if (secondsNow === 0 && previous > 0) sfx.timesUp();
  }, [secondsNow, timer.status, timer.durationMs]);
  if (!timer.durationMs) return null;
  const remaining = Math.max(0, timer.status === "RUNNING" && timer.endsAt !== null
    ? timer.endsAt - now - clockOffset : timer.remainingMs);
  const seconds = Math.ceil(remaining / 1000);
  const fraction = Math.min(1, remaining / timer.durationMs);
  const state = seconds === 0 ? "expired" : seconds <= 5 ? "urgent" : timer.status === "PAUSED" ? "paused" : "";
  const label = seconds === 0 ? "Time’s up" : timer.status === "PAUSED" ? "Paused" : timer.status === "IDLE" ? "Ready" : "";
  return <div className={`show-clock ${state}`} role="timer" aria-label={seconds === 0 ? "Time’s up" : `${seconds} seconds left`}>
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle className="track" cx="50" cy="50" r="44" />
      <circle className="fill" cx="50" cy="50" r="44" pathLength="100" style={{ strokeDashoffset: 100 - fraction * 100 }} />
    </svg>
    <b>{seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : seconds}</b>
    {label && <small>{label}</small>}
  </div>;
}

function ImageClue({ image }: { image: NonNullable<ChallengeView["image"]> }) {
  const [failed, setFailed] = useState(false);
  return failed ? <p className="show-photo missing" role="status">Photo unavailable. The host can replace this challenge.</p> :
    <div className="show-photo">
      <img src={image.src} alt="Mystery photograph" onError={() => setFailed(true)}
        style={{ transform: `scale(${image.scale})`, transformOrigin: `${image.focusX}% ${image.focusY}%` }} />
    </div>;
}

function WavelengthScale({ scale }: { scale: NonNullable<ChallengeView["scale"]> }) {
  return <div className="wavelength">
    <div className="wavelength-labels"><b>{scale.left}</b><b>{scale.right}</b></div>
    <div className="wavelength-track">
      {scale.guess !== null && <i className="guess" style={{ left: `${scale.guess}%` }}><span>{scale.guess}</span></i>}
      {scale.target !== null && <i className="target" style={{ left: `${scale.target}%` }} />}
    </div>
    <div className="wavelength-labels ticks"><span>0</span><span>50</span><span>100</span></div>
  </div>;
}

/** Format-specific layouts for the public item list. Content strings come from the server view. */
function Items({ game }: { game: ChallengeView }) {
  const { id, items } = game;
  if (!items.length) return null;
  if (id === "higher_lower") {
    const [basis, ...pair] = items;
    const split = (item: string) => { const at = item.indexOf(" · "); return at < 0 ? [item, ""] : [item.slice(0, at), item.slice(at + 3)]; };
    return <div className="show-compare">
      <small>{basis}</small>
      <div className="show-compare-row">
        {pair.map((item, i) => {
          const [name, value] = split(item);
          return <div key={i} className={`show-compare-card ${value === "?" ? "hidden" : ""}`}>
            <span>{name}</span><b>{value}</b>
          </div>;
        }).flatMap((card, i) => i ? [<i key={"vs" + i} className="show-vs">vs</i>, card] : [card])}
      </div>
    </div>;
  }
  if (id === "word_chain") return <ol className="show-chain" aria-label="Word chain">
    {items.map((word, i) => <li key={i} className={word.endsWith("…") ? "hint" : "known"}>{word}</li>)}
  </ol>;
  if (id === "trivia") return <ol className="show-options">
    {items.map((option, i) => <li key={i}><i aria-hidden>{String.fromCharCode(65 + i)}</i>{option}</li>)}
  </ol>;
  return <ol className={`show-items ${id}`}>{items.map((item, i) => <li key={i}>{item}</li>)}</ol>;
}

export function ChallengePanel({ game, tier, active, timer, clockOffset }: {
  game: ChallengeView; tier: Tier; active: boolean; timer: TimerView; clockOffset: number;
}) {
  const delta = STEP_DELTA[tier];
  const promptSize = game.prompt.length > 90 ? "long" : game.prompt.length > 48 ? "medium" : "";
  return <section className={`show-card show-challenge ${tier.toLowerCase()} ${active ? "is-active" : "is-brief"}`}>
    <header className="show-challenge-head">
      <Art src={ART.format(game.id)} className="show-format-icon" />
      <div className="show-challenge-title">
        <Difficulty tier={tier} />
        <h1>{game.name}</h1>
      </div>
      {active && <ChallengeClock timer={timer} clockOffset={clockOffset} />}
    </header>
    {!active ? <>
      <p className="show-rules-text">{game.rules}</p>
      <div className="show-goal"><small>To pass</small>{game.goal}</div>
      <div className="show-stakes">
        <div className="pass"><small>Pass</small><b>▲ {spaces(delta)}</b></div>
        <div className="fail"><small>Fail</small><b>▼ {spaces(delta)}</b><span>then a {tierName(tier)} card</span></div>
      </div>
    </> : <>
      {game.prompt && <h2 className={`show-prompt ${promptSize}`}>{game.prompt}</h2>}
      {game.image && <ImageClue key={game.image.src} image={game.image} />}
      {game.scale && <WavelengthScale scale={game.scale} />}
      <Items game={game} />
      {game.previous && <p className={`show-previous ${game.previous.includes("Wrong") ? "wrong" : "right"}`}>
        <small>Last answer</small>{game.previous}</p>}
      {game.reveal && <div className="show-reveal"><small>Answer</small>{game.reveal}</div>}
      {game.progress && <p className="show-progress">{game.progress}</p>}
    </>}
  </section>;
}
