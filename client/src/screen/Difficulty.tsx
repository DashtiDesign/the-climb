import type { Tier } from "../../../shared/renderer-contract";

export const TIERS = ["GREEN", "YELLOW", "RED"] as const;
const labels: Record<Tier, string> = { GREEN: "Green", YELLOW: "Yellow", RED: "Red" };
const symbols: Record<Tier, string> = { GREEN: "●", YELLOW: "◆", RED: "▲" };
export function Difficulty({ tier }: { tier: Tier }) {
  return <span className={`show-tier ${tier.toLowerCase()}`}><i aria-hidden>{symbols[tier]}</i>{labels[tier]}</span>;
}
