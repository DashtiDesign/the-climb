import { useEffect, useState } from "react";
import type { ChallengeView } from "../../../shared/challenge";
import type { TimerView } from "../../../shared/game-events";
import { STEP_DELTA } from "../../../shared/game-events";
import type { Tier } from "../../../shared/renderer-contract";
import { Difficulty } from "./Difficulty";

function ChallengeClock({ timer, clockOffset }: { timer: TimerView; clockOffset: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (timer.status !== "RUNNING") return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, [timer.status, timer.endsAt]);
  if (!timer.durationMs) return null;
  const remaining = timer.status === "RUNNING" && timer.endsAt !== null
    ? timer.endsAt - now - clockOffset : timer.remainingMs;
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  const minutes = Math.floor(seconds / 60);
  const label = seconds === 0 ? "Time’s up" : timer.status === "PAUSED" ? "Paused" : "Timer";
  return <div className={`show-clock ${seconds === 0 ? "expired" : ""}`} role="timer">
    <small>{label}</small><b>{minutes}:{String(seconds % 60).padStart(2, "0")}</b>
  </div>;
}

function ImageClue({ image }: { image: NonNullable<ChallengeView["image"]> }) {
  const [failed, setFailed] = useState(false);
  return failed ? <p role="status">Photo unavailable. The host can replace this challenge.</p> :
    <div className="show-photo">
      <img src={image.src} alt="Mystery object" onError={() => setFailed(true)}
        style={{ transform: `scale(${image.scale})`, transformOrigin: `${image.focusX}% ${image.focusY}%` }} />
    </div>;
}

function WavelengthScale({ scale }: { scale: NonNullable<ChallengeView["scale"]> }) {
  return <div className="wavelength">
    <div className="wavelength-labels"><b>{scale.left}</b><b>{scale.right}</b></div>
    <div className="wavelength-track">
      {scale.guess !== null && <i className="guess" style={{ left: `${scale.guess}%` }} />}
      {scale.target !== null && <i className="target" style={{ left: `${scale.target}%` }} />}
    </div>
    <div className="wavelength-labels"><span>0</span><span>50</span><span>100</span></div>
  </div>;
}

export function ChallengePanel({ game, tier, active, timer, clockOffset }: {
  game: ChallengeView; tier: Tier; active: boolean; timer: TimerView; clockOffset: number;
}) {
  return <section className="show-card show-challenge">
    <div className="show-row">
      <Difficulty tier={tier} />
      {active && <ChallengeClock timer={timer} clockOffset={clockOffset} />}
    </div>
    <h1>{game.name}</h1>
    {!active ? <>
      <p>{game.rules}</p>
      <div className="show-goal">{game.goal}</div>
      <div className="show-stakes">
        <div><strong>Pass</strong> +{STEP_DELTA[tier]} {STEP_DELTA[tier] === 1 ? "space" : "spaces"}</div>
        <div><strong>Fail</strong> −{STEP_DELTA[tier]} &amp; a {tier.toLowerCase()} card</div>
      </div>
    </> : <>
      {game.prompt && <h2 className="show-prompt">{game.prompt}</h2>}
      {game.image && <ImageClue key={game.image.src} image={game.image} />}
      {game.scale && <WavelengthScale scale={game.scale} />}
      {game.items.length > 0 && <ol className={`show-items ${game.id}`}>
        {game.items.map((item, i) => <li key={i}>{item}</li>)}
      </ol>}
      {game.reveal && <div className="show-reveal"><small>Reveal</small>{game.reveal}</div>}
      {game.progress && <p className="show-progress">{game.progress}</p>}
    </>}
  </section>;
}
