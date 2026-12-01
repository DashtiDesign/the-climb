import { useEffect, useRef, useState } from "react";
import { BIOMES } from "../../../shared/board";
import { DEFAULT_VOLUME, SOUNDBOARD, type HostCommand, type HostSnapshot } from "../../../shared/game-events";
import { ART, Art, Die, PawnDot } from "../components/common";
import { useSocialRoom } from "../network/social";
import { ChallengePanel } from "./ChallengePanel";
import { ForfeitPanel } from "./ForfeitPanel";
import { TeamSetup } from "./TeamSetup";
import { Recovery } from "./Recovery";
import { type Dispatch, type HostControls } from "./controls";
import "./host.css";

function PairHost({ room }: { room: ReturnType<typeof useSocialRoom> }) {
  const [code, setCode] = useState(room.roomCode);
  const [credential, setCredential] = useState('');
  const [submitting, setSubmitting] = useState(false);
  return <div className="host-pair col">
    <Art src={ART.logo} alt="The Climb" className="logo-img"/>
    <form className="card col" onSubmit={async e => {
      e.preventDefault(); setSubmitting(true);
      await room.pair(code, credential); setSubmitting(false);
    }}>
      <h1>Pair host phone</h1><p>Scan the host QR on the TV, or enter its room code and private pairing credential.</p>
      <label className="field">Room code
        <input value={code} maxLength={4} minLength={4} required autoCapitalize="characters" autoComplete="off"
          onChange={e => setCode(e.target.value.toUpperCase())}/>
      </label>
      <label className="field">Pairing credential
        <input type="password" autoComplete="off" required value={credential} onChange={e => setCredential(e.target.value)}/>
      </label>
      <button className="btn btn-primary" disabled={!room.connected || submitting || code.length !== 4 || !credential.trim()}>Pair phone</button>
    </form>
  </div>;
}

function GameTurn({ state, dispatch, offset }: HostControls & {offset: number}) {
  const team = state.teams.find(t => t.id === state.activeTeamId);
  if (state.paused) return <section className="card col"><h1>Game paused</h1><p>The turn is saved here.</p>
    <button className="btn btn-primary" onClick={() => dispatch({ type: "resume" })}>Resume game</button></section>;
  switch (state.phase) {
    case "LOBBY": return <TeamSetup state={state} dispatch={dispatch}/>;
    case "WAITING_FOR_ROLL": return <section className="card col host-roll">
      <div className="host-kicker">Physical die</div><h1>Enter the roll</h1>
      <p>Ask <b>{team?.name}</b> to roll the die, then tap the number facing up.</p>
      <div className="host-dice">{[1,2,3,4,5,6].map(value => <button className="btn host-die" key={value}
        aria-label={'Enter roll ' + value} onClick={() => dispatch({ type: "submit-roll", value })}>
        <Die value={value}/><b>{value}</b>
      </button>)}</div>
    </section>;
    case "CHALLENGE_BRIEF":
    case "CHALLENGE_ACTIVE":
      if (state.challenge) return <ChallengePanel key={state.turnNumber + state.challenge.id} state={state} dispatch={dispatch} offset={offset}/>;
      return <section className="card col"><h1>Challenge unavailable</h1>
        <button className="btn" onClick={() => dispatch({ type: "challenge-replace" })}>Replace challenge</button>
        <button className="btn" onClick={() => dispatch({ type: "challenge-skip" })}>Skip without scoring</button></section>;
    case "FORFEIT_DRAW":
    case "FORFEIT_ACTIVE":
      return state.forfeit && <ForfeitPanel forfeit={state.forfeit} dispatch={dispatch}/>;
    case "TURN_END": {
      const next = state.turnOrder[(state.turnOrder.indexOf(state.activeTeamId!) + 1) % state.turnOrder.length];
      const nextTeam = state.teams.find(t => t.id === next);
      return <section className="card col"><h1>Turn complete</h1>
        <p>{team?.name} is on space {team?.tileIndex}. Wait for any forfeit to finish, then hand over.</p>
        {nextTeam && <div className="host-next"><PawnDot p={nextTeam}/><div><small>Up next</small><b>{nextTeam.name}</b></div></div>}
        <button className="btn btn-primary btn-block" onClick={() => dispatch({ type: "next-team" })}>Next team</button></section>;
    }
    case "GAME_OVER": {
      const winner = state.teams.find(t => t.id === state.winnerId);
      return <section className="card col host-finish">
        {winner && <Art src={ART.trophy} className="panel-art"/>}
        <h1>{winner ? winner.name + ' wins!' : 'Race ended'}</h1>
        <ol className="host-standings">{[...state.teams].sort((a,b) => b.tileIndex - a.tileIndex).map(t =>
          <li key={t.id}><div className="row"><PawnDot p={t}/><b>{t.name}</b><span className="spacer"/><small>Space {t.tileIndex}</small></div></li>)}</ol>
        <button className="btn btn-primary" onClick={() => dispatch({ type: "restart" })}>Play again</button>
      </section>;
    }
    case "ROLL_ACCEPTED":
    case "DICE_MOVEMENT": return <section className="card col center" role="status"><h1>Rolled a {state.diceResult}</h1>
      <p>{team?.name} is moving on the board. Undo is in Settings &amp; recovery if this was a mistake.</p></section>;
    case "CHALLENGE_RESULT":
    case "SCORE_MOVEMENT": return <section className="card col center" role="status">
      <h1>{state.outcome === "SUCCESS" ? "Challenge passed" : state.outcome === "FAILURE" ? "Challenge failed" : "Challenge skipped"}</h1>
      <p>{state.outcome === "VOID" ? "The team stays on its landing space." : state.outcome === "FAILURE" ? "The team moves back, then draws a forfeit." : "Watch the team climb on the TV."}</p></section>;
  }
}

const padLabel: Record<string, string> = { drumroll: "🥁 Drumroll", applause: "👏 Applause", aww: "🥺 Aww", ding: "🔔 Ding" };

/** Plays a sound on the TV. Not game state: nothing to undo, nothing saved. */
function Soundboard({ state, dispatch, play }: HostControls & { play: (name: string) => void }) {
  const saved = Math.round((state.settings.volume ?? DEFAULT_VOLUME) * 100);
  const [level, setLevel] = useState(saved);
  useEffect(() => setLevel(saved), [saved]);
  const commit = () => { if (level !== saved) void dispatch({ type: "settings", volume: level / 100 }); };
  return <details className="card host-details host-sounds">
    <summary>Sound effects <small>TV volume {saved}%</small></summary>
    <div className="host-pads">{SOUNDBOARD.map(name =>
      <button key={name} type="button" className="btn" onClick={() => play(name)}>{padLabel[name]}</button>)}
    </div>
    <label className="field host-volume">TV volume
      <input type="range" min="0" max="100" step="5" value={level} onChange={e => setLevel(Number(e.target.value))}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} aria-valuetext={level + "%"}/>
    </label>
    <p className="host-caption-plain">Silent? Click “Sound off” on the TV once to switch sound on.</p>
  </details>;
}

function Header({ state, regionName }: { state: HostSnapshot; regionName?: string }) {
  const active = state.teams.find(t => t.id === state.activeTeamId);
  return <header className="phone-top host-bar">
    {active && state.phase !== "GAME_OVER" ? <><PawnDot p={active}/><div><small>Round {state.round} · {regionName ?? "active team"}</small><b>{active.name}</b></div></> :
      <><Art src={ART.logo} alt="The Climb" className="host-brand"/><b>Host console</b></>}
    <span className="spacer"/><span className="hud-code">{state.roomCode}</span>
  </header>;
}

export function HostApp() {
  const room = useSocialRoom('host');
  const state = room.privateState;
  const focusId = state?.winnerId ?? state?.activeTeamId;
  const focus = state?.teams.find(team => team.id === focusId);
  const region = focus && BIOMES.find(b => b.id === state!.board.positions[focus.tileIndex].biome);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const dispatch: Dispatch = async (command: HostCommand) => {
    if (pending.current || !room.connected) return false;
    pending.current = true; setBusy(true);
    try {
      const { type, ...payload } = command;
      return (await room.send(type, payload)).ok;
    } finally { pending.current = false; setBusy(false); }
  };
  useEffect(() => { window.scrollTo(0, 0); }, [state?.phase, state?.activeTeamId, state?.challenge?.id, state?.forfeit?.card?.id]);
  return <main data-biome={region?.id} style={region ? {
    ['--biome-art' as string]: 'url(/assets/biomes/' + region.id.toLowerCase() + '.webp)'
  } : undefined} className={'phone-bg host-bg' + (state?.settings.highContrast ? ' high-contrast' : '') + (state?.settings.reducedMotion ? ' reduced-motion' : '')}>
    <div className="phone">
      {state && <Header state={state} regionName={region?.name}/>}
      {room.error && <div className="error host-error" role="alert">{room.error}</div>}
      {!room.connected && <div className="reminder" role="status">Connecting to the room…</div>}
      {state ? <fieldset className="host-controls col" disabled={!room.connected || busy} aria-busy={busy}>
        <GameTurn state={state} dispatch={dispatch} offset={room.clockOffset}/>
        <Soundboard state={state} dispatch={dispatch} play={name => void room.playSound(name)}/>
        <Recovery state={state} dispatch={dispatch}/>
      </fieldset> : <PairHost room={room}/>}
    </div>
  </main>;
}
