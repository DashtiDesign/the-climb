import { useState } from "react";
import { FORFEIT_CATALOG as FORFEITS } from "../../../shared/forfeit-catalog";
import { PAWN_COLORS, type PawnColorId, type Team } from "../../../shared/game-events";
import { Art, ART, PawnDot } from "../components/common";
import { tierName, type HostControls, type Dispatch } from "./controls";
import { HostCheckbox } from "./HostCheckbox";

function TeamEditor({ team, defaultColor, dispatch, close }: {
  team?: Team; defaultColor: PawnColorId; dispatch: Dispatch; close: () => void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [count, setCount] = useState(team?.memberCount?.toString() ?? "");
  const [color, setColor] = useState<PawnColorId>(team?.color ?? defaultColor);
  return <form className="host-editor col" onSubmit={async e => {
    e.preventDefault();
    const saved = await dispatch({ type: "team-upsert", teamId: team?.id, name: name.trim(), color,
      memberCount: count ? Number(count) : undefined });
    if (saved) close();
  }}>
    <h3>{team ? "Edit team" : "New team"}</h3>
    <label className="field">Team name
      <input value={name} onChange={e => setName(e.target.value)} required maxLength={48} autoComplete="off" />
    </label>
    <label className="field">Headcount (optional)
      <input type="number" inputMode="numeric" min="1" step="1" value={count} onChange={e => setCount(e.target.value)} />
    </label>
    <fieldset className="host-mascots"><legend>Mascot</legend>
      <div className="color-grid">{PAWN_COLORS.map(m => <button key={m.id} type="button" className="color-opt"
        aria-pressed={color === m.id} style={{ ["--c" as string]: m.hex }} onClick={() => setColor(m.id)}>
        <Art src={ART.pawn(m.id)} /><span>{m.animal}</span>
      </button>)}</div>
    </fieldset>
    <div className="host-two"><button className="btn" type="button" onClick={close}>Cancel</button>
      <button className="btn btn-primary" disabled={!name.trim()}>{team ? "Save team" : "Add team"}</button></div>
  </form>;
}

function DeckSetup({ state, dispatch }: HostControls) {
  const disabled = state.disabledCardIds;
  const supplies = [...new Set(FORFEITS.filter(c => !disabled.includes(c.id)).flatMap(c => c.supplies))];
  return <details className="card host-details">
    <summary>Forfeit decks <small>{FORFEITS.length - disabled.length} enabled</small></summary>
    <p>Choose the cards your group wants to play. Any card can be waived during a turn.</p>
    {(["GREEN", "YELLOW", "RED"] as const).map(tier => {
      const cards = FORFEITS.filter(c => c.tier === tier);
      return <details className="host-deck" key={tier}>
        <summary><span className={'host-dot ' + tier.toLowerCase()} />{tierName(tier)} deck
          <small>{cards.filter(c => !disabled.includes(c.id)).length} / {cards.length}</small></summary>
        {cards.map(card => <label className="host-check host-card-choice" key={card.id}>
          <HostCheckbox checked={!disabled.includes(card.id)} change={enabled => dispatch({
            type: "configure-deck", disabledCardIds: enabled ? disabled.filter(id => id !== card.id) : [...disabled, card.id]
          })} /><span><strong>{card.name}</strong><small>{card.task}</small></span>
        </label>)}
      </details>;
    })}
    <h3>Supplies</h3><p>A physical d6, paper and pens{(supplies.length ? ", " + supplies.join(", ") : "")}.</p>
  </details>;
}

export function TeamSetup({ state, dispatch }: HostControls) {
  const [editing, setEditing] = useState<string | null>(null);
  const teams = state.turnOrder.map(id => state.teams.find(t => t.id === id)!).filter(Boolean);
  const ordered = teams.length ? teams : state.teams;
  const move = (index: number, direction: number) => {
    const ids = ordered.map(t => t.id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    dispatch({ type: "team-reorder", teamIds: ids });
  };
  const selected = ordered.find(t => t.id === editing);
  const nextColor = PAWN_COLORS.find(m => !ordered.some(t => t.color === m.id)) ?? PAWN_COLORS[ordered.length % PAWN_COLORS.length];
  return <>
    <section className="card col">
      <div><div className="host-kicker">Game setup</div><h1>Team lineup</h1></div>
      <p>Teams take turns in this order. Each team shares a mascot and rolls one physical die.</p>
      {ordered.map((team, index) => <div className="host-roster" key={team.id}>
        <div className="row"><PawnDot p={team}/><strong>{index + 1}. {team.name}</strong></div>
        <div className="row wrap host-roster-controls">
          <button className="btn btn-sm" onClick={() => setEditing(team.id)} aria-label={'Edit ' + team.name}>Edit</button>
          <button className="btn btn-sm" disabled={!index} onClick={() => move(index, -1)} aria-label={'Move ' + team.name + ' up'}>↑</button>
          <button className="btn btn-sm" disabled={index === ordered.length - 1} onClick={() => move(index, 1)} aria-label={'Move ' + team.name + ' down'}>↓</button>
          <button className="btn btn-sm btn-ghost" onClick={() => {
            if (window.confirm('Remove ' + team.name + ' from the lineup?')) dispatch({ type: "team-remove", teamId: team.id });
          }} aria-label={'Remove ' + team.name}>Remove</button>
        </div>
      </div>)}
      {editing ? <TeamEditor key={editing} team={selected} defaultColor={nextColor.id} dispatch={dispatch} close={() => setEditing(null)} /> :
        <button className="btn btn-sky" onClick={() => setEditing("new")}>Add team</button>}
    </section>
    <DeckSetup state={state} dispatch={dispatch}/>
    <button className="btn btn-primary btn-block" disabled={ordered.length < 2 || Boolean(editing)} onClick={() => dispatch({ type: "start" })}>Start game</button>
    {ordered.length < 2 && <p className="host-caption">Add at least two teams to start.</p>}
  </>;
}
