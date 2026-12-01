import type { ForfeitView } from "../../../shared/forfeit-types";
import type { Tier } from "../../../shared/renderer-contract";
import { ART, Art } from "../components/common";
import { Difficulty, TIERS } from "./Difficulty";

const tierName = (tier: Tier) => tier.charAt(0) + tier.slice(1).toLowerCase();
const symbols: Record<Tier, string> = { GREEN: "●", YELLOW: "◆", RED: "▲" };

function Decks({ selected, drawn }: { selected: Tier; drawn: boolean }) {
  return <div className={`show-decks ${drawn ? "drawn" : ""}`} aria-label={`${tierName(selected)} deck selected`}>
    {TIERS.map(tier => <div key={tier} className={`show-deck ${tier.toLowerCase()} ${selected === tier ? "selected" : ""}`}>
      <div className="show-deck-stack" aria-hidden>
        <Art src={ART.cardBack(tier)} fallback={<span className="show-deck-fallback">{symbols[tier]}</span>} />
      </div>
      <Difficulty tier={tier} />
    </div>)}
  </div>;
}

export function ForfeitPanel({ forfeit, tier }: { forfeit: ForfeitView | null; tier: Tier }) {
  const card = forfeit?.card;
  const drawTier = forfeit?.parent?.id === "red_double_punishment" ? "GREEN" : tier;
  const face = card?.tier ?? drawTier;
  const status = forfeit?.status;
  return <section className={`show-card show-forfeit ${face.toLowerCase()}`}>
    <Decks selected={face} drawn={!!card} />
    {card ? <div key={card.id} className="show-flip">
      <div className="show-flip-inner">
        <div className="show-flip-back" aria-hidden><Art src={ART.cardBack(card.tier)} /></div>
        <article className={`show-face ${card.tier.toLowerCase()}`}>
          <div className="show-face-top">
            <span className="show-face-medal" aria-hidden>{symbols[card.tier]}</span>
            <span>{forfeit?.parent ? `${forfeit.parent.name}${forfeit.progress && forfeit.progress.total > 0
              ? ` · card ${forfeit.progress.completed + 1} of ${forfeit.progress.total}` : ""}` : `${tierName(card.tier)} forfeit`}</span>
          </div>
          <h1>{card.name}</h1>
          <p>{card.task}</p>
          {card.requiresConsent && <div className="show-note">Only with the player’s agreement</div>}
        </article>
      </div>
    </div> : <div className="show-forfeit-wait">
      <h1>{status === "EMPTY" ? "This deck is empty" : "Forfeit time"}</h1>
      <p>{status === "EMPTY" ? "The host will waive this one." : `The host draws from the ${tierName(drawTier)} deck.`}</p>
    </div>}
    <p className="show-footnote">{status === "CHOICE" ? "Opponents, pick a Red card out loud. The host confirms it." :
      card ? "Not up for it? Ask the host to swap or waive it. The move back still counts." : "Lost the challenge, so draw a card."}</p>
  </section>;
}
