import { useState } from "react";
import type { ForfeitAction, ForfeitCard, ForfeitView } from "../../../shared/forfeit-types";
import { tierName, type Dispatch } from "./controls";

type Act = (control: ForfeitAction) => Promise<boolean>;

function CompleteCard({ card, act }: { card: ForfeitCard; act: Act }) {
  const [consent, setConsent] = useState(false);
  const [nominee, setNominee] = useState("");
  const [second, setSecond] = useState("");
  const two = card.id === "red_double_trouble";
  const compound = card.id === "red_double_punishment";
  return <form className="col" onSubmit={e => {
    e.preventDefault();
    act({ type: "COMPLETE", nominee: nominee.trim(), secondNominee: second.trim(), consent });
  }}>
    {(two || card.ongoing) && <label className="field">{two ? "First volunteer" : "Whose reminder?"}
      <input required maxLength={80} value={nominee} onChange={e => setNominee(e.target.value)} placeholder="Name or nickname"/>
    </label>}
    {two && <label className="field">Second volunteer
      <input required maxLength={80} value={second} onChange={e => setSecond(e.target.value)} placeholder="Name or nickname"/>
    </label>}
    {card.requiresConsent && <label className="host-check">
      <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)}/>
      <span>{two ? "Both volunteers have agreed." : "The participant has agreed."}</span>
    </label>}
    <button className="btn btn-green" disabled={(card.requiresConsent && !consent) || ((two || card.ongoing) && !nominee.trim()) ||
      (two && (!second.trim() || nominee.trim().toLowerCase() === second.trim().toLowerCase()))}>
      {compound ? "Draw Green cards" : "Complete forfeit"}</button>
  </form>;
}

export function ForfeitPanel({ forfeit, dispatch }: { forfeit: ForfeitView; dispatch: Dispatch }) {
  const { status, card, parent, progress } = forfeit;
  const act: Act = control => dispatch({ type: "forfeit-action", control });
  const color = card?.tier ?? (parent?.id === "red_double_punishment" ? "GREEN" : forfeit.tier);
  return <section className="card col host-forfeit">
    <div className={'host-tier ' + color.toLowerCase()}>{tierName(color)} forfeit</div>
    {parent && <div className="host-kicker">{parent.name}{progress && progress.total > 0 && ' · Card ' + (progress.completed + 1) + ' of ' + progress.total}</div>}
    {status === "READY" && <>
      <h1>Draw a card</h1><p>Reveal a task from the original landing color’s deck. The team can always opt out.</p>
      <button className="btn btn-primary" onClick={() => act({ type: "DRAW" })}>Draw card</button>
    </>}
    {card && <><h1>{card.name}</h1><p className="host-prompt">{card.task}</p>
      {card.guidance && <p>{card.guidance}</p>}</>}
    {status === "CHOICE" && <>
      {forfeit.choices.length ? <><h2>Opponents’ choice</h2>
        {forfeit.choices.map(c => <button className="btn" key={c.id} onClick={() => act({ type: "CHOOSE", cardId: c.id })}>{c.name}</button>)}</> :
        <p>There are no eligible Red alternatives. Substitute or waive this card.</p>}
    </>}
    {card && (status === "CARD" || status === "CHILD") && <CompleteCard key={card.id} card={card} act={act}/>}
    {status === "EMPTY" && <><h1>Deck unavailable</h1><p>Waive the remaining task to finish this turn.</p></>}
    {card && <button className="btn" onClick={() => act({ type: "REDRAW" })}>Substitute card</button>}
    <button className="btn btn-ghost" onClick={() => act({ type: "WAIVE" })}>Waive</button>
  </section>;
}
