import { useState } from "react";
import { type HostControls } from "./controls";
import { HostCheckbox } from "./HostCheckbox";

function AdjustPosition({ state, dispatch }: HostControls) {
  const [id, setId] = useState(state.activeTeamId ?? state.teams[0]?.id);
  const team = state.teams.find(t => t.id === id) ?? state.teams[0];
  const [position, setPosition] = useState('');
  return <form className="col host-editor" onSubmit={async e => {
    e.preventDefault();
    if (await dispatch({ type: "adjust-position", teamId: team.id, tileIndex: Number(position) })) setPosition('');
  }}>
    <h3>Position correction</h3>
    <p>Move a mascot without starting a challenge.</p>
    <label className="field">Team<select value={team.id} onChange={e => { setId(e.target.value); setPosition(''); }}>
      {state.teams.map(t => <option value={t.id} key={t.id}>{t.name} · space {t.tileIndex}</option>)}
    </select></label>
    <label className="field">New space
      <input type="number" inputMode="numeric" required min="0" max={state.board.finishIndex} step="1"
        placeholder={'0–' + state.board.finishIndex} value={position} onChange={e => setPosition(e.target.value)}/>
    </label>
    <button className="btn" disabled={position === ''}>Apply position</button>
  </form>;
}

export function Recovery({ state, dispatch }: HostControls) {
  const inGame = state.phase !== 'LOBBY' && state.phase !== 'GAME_OVER';
  return <>
    {state.reminders.length > 0 && <section className="card col"><h2>Ongoing forfeits</h2>
      {state.reminders.map(r => <div className="host-reminder" key={r.id}><div><b>{r.name}</b>
        <small>{r.nominee} · until {state.teams.find(t => t.id === r.teamId)?.name}’s next turn</small></div>
        <button className="btn btn-sm" disabled={state.paused} onClick={() => dispatch({ type: "forfeit-action", control: { type: "END_REMINDER", id: r.id } })}>End effect</button>
      </div>)}
    </section>}
    <details className="card host-details"><summary>Settings &amp; recovery</summary>
      <div className="col">
        <div className="host-settings">
          {([["muted", "Mute sound"], ["reducedMotion", "Reduced motion"], ["highContrast", "High contrast"]] as const).map(([setting, label]) =>
            <label key={setting} className="host-check"><HostCheckbox checked={state.settings[setting]}
              change={enabled => dispatch({ type: "settings", [setting]: enabled })}/>{label}</label>)}
        </div>
        {inGame && !state.paused && <button className="btn" onClick={() => dispatch({ type: "pause" })}>Pause game</button>}
        {state.canUndo && <button className="btn" onClick={() => {
          if (window.confirm('Undo the last game action and restore the previous board, timer and cards?')) dispatch({ type: "undo" });
        }}>Undo last action</button>}
        {!state.paused && (state.phase === "WAITING_FOR_ROLL" || state.phase === "TURN_END") &&
          <AdjustPosition key={state.turnNumber} state={state} dispatch={dispatch}/>}
        {inGame && <button className="btn btn-ghost" onClick={() => {
          if (window.confirm('End this race now?')) dispatch({ type: "end" });
        }}>End game</button>}
      </div>
    </details>
  </>;
}
