import { useEffect, useRef, useState } from "react";
import type { ChallengeAction, ChallengeControl, ChallengeId } from "../../../shared/challenge";
import { STEP_DELTA, type TimerView } from "../../../shared/game-events";
import { ART, Art } from "../components/common";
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
  return <strong className={'host-time' + (seconds === 0 ? ' expired' : seconds <= 5 ? ' urgent' : '')} role="timer"
    aria-label={seconds + ' seconds remaining'}>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</strong>;
}

function NumberControl({ control, act }: { control: ChallengeControl; act: (a: ChallengeAction) => Promise<boolean> }) {
  const [number, setNumber] = useState("");
  return <form className="host-number" onSubmit={async e => {
    e.preventDefault();
    if (await act({ action: control.action, value: Number(number) })) setNumber("");
  }}>
    <label className="field">{control.label}
      <span className="host-number-row">
        <input type="number" inputMode="numeric" value={number} onChange={e => setNumber(e.target.value)}
          required min={control.min} max={control.max} step="1" placeholder={control.min !== undefined ? `${control.min}+` : "0–100"} />
        <button className="btn btn-sky" disabled={number === ""}>Set</button>
      </span>
    </label>
  </form>;
}

const clueRole: Partial<Record<ChallengeId, { button: string; kicker: string }>> = {
  wavelength: { button: "Show target to the clue-giver", kicker: "Clue-giver only" },
  charades: { button: "Show word to the actor", kicker: "Actor only · act it out, no words" },
  taboo: { button: "Show card to the describer", kicker: "Describer only · don’t say these" },
};
// Formats whose clue changes word by word: scoring stays inside the private view.
const liveClue = new Set<ChallengeId>(["charades", "taboo"]);
// Tone for each tap target in the dock.
const tone: Record<string, string> = { correct: "btn-green", match: "btn-green", incorrect: "btn-red", higher: "btn-sky", lower: "btn-sky" };
// Small, optional extras that should not compete with the main taps.
const minor = (id: ChallengeId, action: string) => action === "reveal" && (id === "trivia" || id === "the_connection");

function PrivateClue({ name, clue, role, progress, controls, act, close }: {
  name: string; clue: string; role?: { kicker: string }; progress: string;
  controls: ChallengeControl[]; act: (a: ChallengeAction) => Promise<boolean>; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  // Wavelength clues read "85 on the scale from A (0) to B (100)": lead with the number.
  const scale = /^(\d+) (on the scale from .*)$/.exec(clue);
  const [word, ...rest] = scale ? [scale[1], scale[2]] : clue.split("\n");
  return <dialog ref={dialog} className="card host-handoff" aria-label="Private clue" onCancel={close}>
    <div className="col">
      <div className="host-kicker">{role?.kicker ?? "Host only"}</div>
      <h2>{name}</h2>
      <div className="host-clue" key={clue}><b>{word}</b>{rest.map((line, i) => <span key={i} className={line.startsWith("Forbidden") ? "forbidden" : undefined}>{line}</span>)}</div>
      {controls.length > 0 && <>
        <div className="host-handoff-progress">{progress}</div>
        <div className="host-two">{controls.map((c, i) =>
          <button key={c.action} className={'btn ' + (i === 0 ? 'btn-green' : '')} onClick={() => act({ action: c.action })}>{c.label}</button>)}
        </div>
      </>}
      <button className="btn btn-primary" autoFocus onClick={close}>Hide &amp; return to controls</button>
    </div>
  </dialog>;
}

export function ChallengePanel({ state, dispatch, offset }: HostControls & { offset: number }) {
  const challenge = state.challenge!;
  const secret = state.privateChallenge;
  const brief = state.phase === "CHALLENGE_BRIEF";
  const [showClue, setShowClue] = useState(false);
  // Charades and Taboo keep the private view open as the word changes; others close on change.
  const live = liveClue.has(challenge.id);
  useEffect(() => { setShowClue(false); }, [challenge.id, live ? null : secret?.clue]);
  const role = clueRole[challenge.id];
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [challenge.image?.src]);
  const tier = state.landingTier!;
  const delta = STEP_DELTA[tier];
  const act = (control: ChallengeAction) => dispatch({ type: "challenge-action", control });
  const controls = secret?.controls ?? [];
  const taps = controls.filter(c => !c.input && !minor(challenge.id, c.action));
  const extras = controls.filter(c => !c.input && minor(challenge.id, c.action));
  const inputs = controls.filter(c => c.input);
  const suggested = brief ? null : secret?.suggested ?? null;
  // When only the host holds the phone, show the answer inline: no pop-up between question and tap.
  const inlineAnswer = !role && secret?.clue;
  const resolve = (outcome: "SUCCESS" | "FAILURE") => dispatch({ type: "challenge-resolve", outcome });

  return <>
    {showClue && secret?.clue && <PrivateClue name={challenge.name} clue={secret.clue} role={role} progress={challenge.progress}
      controls={live && !brief ? controls.filter(c => !c.input) : []} act={act} close={() => setShowClue(false)}/>}

    <section className={'card col host-challenge ' + tier.toLowerCase() + (brief ? '' : ' compact')}>
      <div className="host-challenge-head">
        <Art src={ART.format(challenge.id)} className="host-format-icon"/>
        <div>
          <div className={'host-tier ' + tier.toLowerCase()}>{tierName(tier)} · {brief ? 'read the rules aloud' : 'in play'}</div>
          <h1>{challenge.name}</h1>
          {!brief && <small className="host-goal-line">To pass: {challenge.goal}</small>}
        </div>
      </div>
      {brief && <><p className="host-goal"><small>To pass</small>{challenge.goal}</p><p className="host-rules">{challenge.rules}</p></>}
    </section>

    {!brief && (challenge.progress || state.timer.durationMs > 0) && <section className="card host-status">
      {challenge.progress && <div className="host-progress">{challenge.progress}</div>}
      {state.timer.durationMs > 0 && <div className="host-timer-row">
        <Timer timer={state.timer} offset={offset}/>
        <button className="btn btn-sm" disabled={state.timer.status === "EXPIRED"} onClick={() => dispatch({ type: "timer-control", action: state.timer.status === "RUNNING" ? "PAUSE" : "START" })}>
          {state.timer.status === "RUNNING" ? "Pause timer" : state.timer.status === "PAUSED" ? "Resume timer" : "Start timer"}</button>
        <button className="btn btn-sm" onClick={() => dispatch({ type: "timer-control", action: "RESET" })}>Reset timer</button>
      </div>}
    </section>}

    {!brief && <section className="card col host-question">
      <small className="host-label">On the TV</small>
      {challenge.prompt && <strong className="host-prompt">{challenge.prompt}</strong>}
      {inlineAnswer && <div className="host-answer"><small>Answer · host only</small><b>{secret!.clue}</b>
        {secret!.notes && <span>{secret!.notes}</span>}</div>}
      {challenge.image && (imageFailed ? <p className="error">Image unavailable. Replace this challenge or skip it.</p> :
        <div className="host-crop"><img src={challenge.image.src} alt="Mystery photograph" style={{
          transform: 'scale(' + challenge.image.scale + ')', transformOrigin: challenge.image.focusX + '% ' + challenge.image.focusY + '%'
        }} onError={() => setImageFailed(true)} /></div>)}
      {challenge.items.length > 0 && <ul className="host-items">{challenge.items.map((item, i) => <li key={i}>{item}</li>)}</ul>}
      {challenge.scale && <div className="host-scale"><b>{challenge.scale.left}</b><span>0 – 100</span><b>{challenge.scale.right}</b></div>}
      {challenge.previous && <p className={'host-previous ' + (challenge.previous.includes("Wrong") ? 'wrong' : 'right')}>Last: {challenge.previous}</p>}
      {challenge.reveal && <p className="host-reveal">{challenge.reveal}</p>}
    </section>}

    {(role || (brief && secret?.notes) || (!inlineAnswer && secret?.notes)) && <section className="card col host-private">
      {secret?.notes && <p>{secret.notes}</p>}
      {role && secret?.clue && <button className="btn btn-violet" onClick={() => setShowClue(true)}>{role.button}</button>}
    </section>}

    {!brief && inputs.length > 0 && <section className="card col host-run">
      {inputs.map(c => <NumberControl key={c.action} control={c} act={act}/>)}
    </section>}

    <div className="host-actions">
      {brief ? <button className="btn btn-primary btn-block" onClick={() => dispatch({ type: "challenge-start" })}>Start challenge</button> : <>
        {suggested && <p className={'host-verdict ' + (suggested === "SUCCESS" ? 'pass' : 'fail')} role="status">
          {suggested === "SUCCESS" ? `Looks like a pass. Tap Pass to move ${delta} forward.` : `Looks like a fail. Tap Fail to move ${delta} back.`}</p>}
        {!suggested && taps.length > 0 && <div className={'host-taps' + (taps.length === 1 ? ' single' : '')}>
          {taps.map(c => <button key={c.action} className={'btn ' + (tone[c.action] ?? 'btn-sky')} onClick={() => act({ action: c.action })}>{c.label}</button>)}
        </div>}
        {!suggested && extras.map(c => <button key={c.action} className="btn btn-sm btn-ghost host-extra" onClick={() => act({ action: c.action })}>{c.label}</button>)}
        <div className={'host-two host-resolve' + (suggested ? ' decided' : '')}>
          <button className={'btn ' + (suggested === "FAILURE" ? 'btn-ghost' : 'btn-green') + (suggested === "SUCCESS" ? ' suggested' : '')} onClick={() => resolve("SUCCESS")}>Pass (+{delta})</button>
          <button className={'btn ' + (suggested === "SUCCESS" ? 'btn-ghost' : 'btn-red') + (suggested === "FAILURE" ? ' suggested' : '')} onClick={() => resolve("FAILURE")}>Fail (−{delta})</button>
        </div>
      </>}
    </div>

    {/* Escapes for broken or unsuitable content sit below the dock, away from the scoring taps. */}
    <div className="host-secondary">
      <button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: "challenge-replace" })}>Replace challenge</button>
      <button className="btn btn-sm btn-ghost" onClick={() => dispatch({ type: "challenge-skip" })}>Skip without scoring</button>
    </div>
  </>;
}
