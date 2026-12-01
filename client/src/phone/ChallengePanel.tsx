import { useEffect, useRef, useState } from "react";
import type { ChallengeAction, ChallengeControl } from "../../../shared/challenge";
import { STEP_DELTA, type TimerView } from "../../../shared/game-events";
import { tierName, type HostControls } from "./controls";

function Timer({ timer, offset }: { timer: TimerView; offset: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (timer.status !== "RUNNING") return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, [timer.status, timer.endsAt]);
  const ms = timer.endsAt === null ? timer.remainingMs : timer.endsAt - now - offset;
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return <strong className="host-time" role="timer" aria-label={seconds + ' seconds remaining'}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</strong>;
}

function FormatControl({ control, act }: { control: ChallengeControl; act: (a: ChallengeAction) => Promise<boolean> }) {
  const [number, setNumber] = useState("");
  if (control.input === "number") return <form className="col" onSubmit={async e => {
    e.preventDefault();
    if (await act({ action: control.action, value: Number(number) })) setNumber("");
  }}>
    <label className="field">{control.label}
      <input type="number" inputMode="numeric" value={number} onChange={e => setNumber(e.target.value)}
        required min={control.min} max={control.max} step="1" />
    </label>
    <button className="btn btn-sky" disabled={number === ""}>{control.label}</button>
  </form>;
  return <button className="btn" onClick={() => act({ action: control.action })}>{control.label}</button>;
}

function PrivateClue({ name, clue, player, close }: { name: string; clue: string; player: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return <dialog ref={dialog} className="card host-handoff" aria-label="Private clue" onCancel={close}>
    <div className="col"><div className="host-kicker">{player ? "For the clue-giver only" : "For the host only"}</div>
      <h1>{name}</h1><div className="host-clue">{clue}</div>
      <button className="btn btn-primary" autoFocus onClick={close}>Hide clue &amp; return</button></div>
  </dialog>;
}

export function ChallengePanel({ state, dispatch, offset }: HostControls & { offset: number }) {
  const challenge = state.challenge!;
  const secret = state.privateChallenge;
  const brief = state.phase === "CHALLENGE_BRIEF";
  const [showClue, setShowClue] = useState(false);
  useEffect(() => { setShowClue(false); }, [challenge.id, secret?.clue]);
  const playerClue = ["wavelength", "charades", "taboo"].includes(challenge.id);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [challenge.image?.src]);
  const tier = state.landingTier!;
  const delta = STEP_DELTA[tier];

  return <>
    {showClue && secret?.clue && <PrivateClue name={challenge.name} clue={secret.clue} player={playerClue} close={() => setShowClue(false)}/>}
    <section className="card col">
      <div className={'host-tier ' + tier.toLowerCase()}>{tierName(tier)} challenge</div>
      <h1>{challenge.name}</h1><p>{challenge.rules}</p>
      <p className="host-goal">{challenge.goal}</p>
      {challenge.prompt && <strong className="host-prompt">{challenge.prompt}</strong>}
      {challenge.image && (imageFailed ? <p className="error">Image unavailable. Replace this challenge or skip it.</p> :
        <div className="host-crop"><img src={challenge.image.src} alt="Mystery object" style={{
          transform: 'scale(' + challenge.image.scale + ')', transformOrigin: challenge.image.focusX + '% ' + challenge.image.focusY + '%'
        }} onError={() => setImageFailed(true)} /></div>)}
      {challenge.items.length > 0 && <ul className="host-items">{challenge.items.map((item, i) => <li key={i}>{item}</li>)}</ul>}
      {challenge.scale && <div className="host-scale"><b>{challenge.scale.left}</b><span>0 – 100</span><b>{challenge.scale.right}</b></div>}
      {challenge.progress && <div className="host-goal">{challenge.progress}</div>}
      {challenge.reveal && <p className="host-reveal">{challenge.reveal}</p>}
    </section>
    {secret && (secret.clue || secret.notes) && <section className="card col host-private">
      <h2>Host notes</h2>
      {secret.notes && <p>{secret.notes}</p>}
      {secret.clue && <button className="btn btn-violet" onClick={() => setShowClue(true)}>
        {playerClue ? "Show clue to nominated player" : "View private answer"}</button>}
    </section>}
    {brief ? <button className="btn btn-primary" onClick={() => dispatch({ type: "challenge-start" })}>Start challenge</button> : <>
      {state.timer.durationMs > 0 && <section className="card col">
        <div className="row"><h2>Timer</h2><span className="spacer"/><Timer timer={state.timer} offset={offset}/></div>
        {state.timer.status === "EXPIRED" && <p role="status">Time’s up. Judge the result below.</p>}
        <div className="host-two">
          <button className="btn" disabled={state.timer.status === "EXPIRED"} onClick={() => dispatch({ type: "timer-control", action: state.timer.status === "RUNNING" ? "PAUSE" : "START" })}>
            {state.timer.status === "RUNNING" ? "Pause timer" : state.timer.status === "PAUSED" ? "Resume timer" : "Start timer"}</button>
          <button className="btn" onClick={() => dispatch({ type: "timer-control", action: "RESET" })}>Reset timer</button>
        </div>
      </section>}
      {Boolean(secret?.controls.length) && <section className="card col"><h2>Run the challenge</h2>
        {secret!.controls.map(c => <FormatControl key={c.action} control={c} act={control => dispatch({ type: "challenge-action", control })}/>)}
      </section>}
      <div className="host-two">
        <button className="btn btn-green" onClick={() => dispatch({ type: "challenge-resolve", outcome: "SUCCESS" })}>Pass (+{delta})</button>
        <button className="btn btn-red" onClick={() => dispatch({ type: "challenge-resolve", outcome: "FAILURE" })}>Fail (−{delta})</button>
      </div>
    </>}
    <div className="host-two">
      <button className="btn" onClick={() => dispatch({ type: "challenge-replace" })}>Replace challenge</button>
      <button className="btn" onClick={() => dispatch({ type: "challenge-skip" })}>Skip without scoring</button>
    </div>
  </>;
}
