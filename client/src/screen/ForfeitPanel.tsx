import type { ForfeitView } from "../../../shared/forfeit-types";
import type { Tier } from "../../../shared/renderer-contract";
import { Art } from "../components/common";
import { Difficulty, TIERS } from "./Difficulty";

function Decks({ selected }: { selected: Tier }) {
  return <div className="show-decks" aria-label={`${selected.toLowerCase()} deck selected`}>
    {TIERS.map(tier => <div key={tier} className={`show-deck ${tier.toLowerCase()} ${selected === tier ? "selected" : ""}`}>
      <div className="show-deck-back" aria-hidden>
        {tier !== "YELLOW" ? <Art src={`/assets/ui/card-${tier.toLowerCase()}.webp`} /> : <span>◆</span>}
      </div>
      <Difficulty tier={tier} />
    </div>)}
  </div>;
}

export function ForfeitPanel({ forfeit, tier }: { forfeit: ForfeitView | null; tier: Tier }) {
  const card = forfeit?.card;
  const drawTier = forfeit?.parent?.id === "red_double_punishment" ? "GREEN" : tier;
  return <section className="show-card show-forfeit">
    <Decks selected={card?.tier ?? drawTier} />
    {card ? <div key={card.id} className={`show-face ${card.tier.toLowerCase()}`}>
      {forfeit?.parent && <div className="show-kicker">{forfeit.parent.name}{forfeit.progress &&
        ` · ${forfeit.progress.completed + 1} of ${forfeit.progress.total}`}</div>}
      <h1>{card.name}</h1>
      <p>{card.task}</p>
      {card.requiresConsent && <div className="show-note">Only with the participant’s agreement.</div>}
    </div> : <h1>{forfeit?.status === "EMPTY" ? "Deck unavailable" : "Draw a forfeit"}</h1>}
    <p className="show-footnote">{forfeit?.status === "CHOICE" ? "Opponents choose a card aloud. The host confirms it." :
      forfeit?.status === "EMPTY" ? "The host can waive this forfeit." :
      card ? "Anyone can ask the host for a different card or pass." : "The host draws from the highlighted stack."}</p>
  </section>;
}
