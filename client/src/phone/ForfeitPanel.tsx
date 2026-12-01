import { useState } from "react";
import type { ForfeitAction, ForfeitCard, ForfeitView } from "../../../shared/forfeit-types";
import { ART, Art } from "../components/common";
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
    {(two || card.ongoing) && <label className="field">{two ? "First volunteer" : "Who is doing it? (for the reminder)"}
      <input required maxLength={80} value={nominee} onChange={e => setNominee(e.target.value)} placeholder="Name or nickname"/>
    </label>}
    {two && <label className="field">Second volunteer
      <input required maxLength={80} value={second} onChange={e => setSecond(e.target.value)} placeholder="Name or nickname"/>
    </label>}
    {card.requiresConsent && <label className="host-check host-consent">
      <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)}/>
      <span>{two ? "Both volunteers have agreed." : "The participant has agreed."}</span>
    </label>}
    <button className="btn btn-green" disabled={(card.requiresConsent && !consent) || ((two || card.ongoing) && !nominee.trim()) ||
      (two && (!second.trim() || nominee.trim().toLowerCase() === second.trim().toLowerCase()))}>
      {compound ? "Draw the Green cards" : "Complete forfeit"}</button>
  </form>;
}

export function ForfeitPanel({ forfeit, dispatch }: { forfeit: ForfeitView; dispatch: Dispatch }) {
  const { status, card, parent, progress } = forfeit;
  const act: Act = control => dispatch({ type: "forfeit-action", control });
  const color = card?.tier ?? (parent?.id === "red_double_punishment" ? "GREEN" : forfeit.tier);
  return <section className={'card col host-forfeit ' + color.toLowerCase()}>
    <div className="host-forfeit-head">
      <Art src={ART.cardBack(color)} className="host-card-back"/>
      <div>
        <div className={'host-tier ' + color.toLowerCase()}>{tierName(color)} forfeit</div>
        {parent && <div className="host-kicker">{parent.name}{progress && progress.total > 0 && ' · card ' + (progress.completed + 1) + ' of ' + progress.total}</div>}
        {status === "READY" && <h1>Draw a card</h1>}
        {card && <h1>{card.name}</h1>}
        {status === "EMPTY" && <h1>Deck unavailable</h1>}
      </div>
    </div>
    {status === "READY" && <>
      <p>Draw from the {tierName(color)} deck. Players can always opt out; the move back still stands.</p>
      <button className="btn btn-primary btn-block" onClick={() => act({ type: "DRAW" })}>Draw card</button>
    </>}
    {card && <><p className="host-prompt">{card.task}</p>
      {card.guidance && <p className="host-guidance">{card.guidance}</p>}</>}
    {status === "CHOICE" && (forfeit.choices.length ? <div className="col">
      <h2>Opponents pick one</h2>
      <div className="host-choices">{forfeit.choices.map(c => <button className="host-choice" key={c.id} onClick={() => act({ type: "CHOOSE", cardId: c.id })}>
        <b>{c.name}</b><small>{c.task}</small></button>)}</div>
    </div> : <p>There are no eligible Red alternatives. Substitute or waive this card.</p>)}
    {card && (status === "CARD" || status === "CHILD") && <CompleteCard key={card.id} card={card} act={act}/>}
    {status === "EMPTY" && <p>No eligible cards are left in this deck. Waive the rest to finish the turn.</p>}
    <div className="host-two host-forfeit-alt">
      {card && <button className="btn btn-sm" onClick={() => act({ type: "REDRAW" })}>Substitute card</button>}
      <button className={'btn btn-sm btn-ghost' + (card ? '' : ' host-span')} onClick={() => act({ type: "WAIVE" })}>Waive</button>
    </div>
  </section>;
}
