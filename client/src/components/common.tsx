import { useState } from "react";
import type { ForfeitDefinition } from "../../../shared/content-schema";
import { PAWN_COLORS, type PlayerState, type RoomSnapshot } from "../../../shared/game-events";

export const colorHex = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.hex ?? "#ccc";
export const colorName = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.name ?? id;
export const animalName = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.animal ?? "";
export const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";

/** Generated art. Every image has a CSS fallback, so a missing file never breaks play. */
export const ART = {
  pawn: (color: string) => `/assets/pawns/${color}.webp`,
  tile: (tier: string) => `/assets/board/${tier.toLowerCase()}.webp`,
  game: (id: string) => `/assets/minigames/${id}.webp`,
  logo: "/assets/ui/logo.webp",
  die: "/assets/ui/die.webp",
  trophy: "/assets/ui/trophy.webp",
  cardBack: (tier: "GREEN" | "RED") => `/assets/ui/card-${tier.toLowerCase()}.webp`,
  hero: "/assets/ui/hero.webp",
};

/** <img> that hides itself (or shows a fallback) if the file fails to load. */
export function Art({ src, alt = "", className, fallback = null, style }: { src: string; alt?: string; className?: string; fallback?: React.ReactNode; style?: React.CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <img src={src} alt={alt} className={className} style={style} onError={() => setFailed(true)} draggable={false} />;
}

export function playerById(s: RoomSnapshot | null, id: string | null | undefined): PlayerState | undefined {
  return s?.players.find((p) => p.id === id);
}

/** Round avatar: the player's plush character in their colour disc, initial as fallback. */
export function PawnDot({ p, size, off }: { p: Pick<PlayerState, "name" | "color">; size?: "lg" | "xl"; off?: boolean }) {
  return (
    <span className={`avatar ${size ?? ""} ${off ? "off" : ""}`} style={{ ["--c" as string]: colorHex(p.color) }} aria-hidden>
      <Art src={ART.pawn(p.color)} fallback={initial(p.name)} />
    </span>
  );
}

export function GameIcon({ id, className = "game-icon" }: { id: string | undefined; className?: string }) {
  if (!id) return null;
  return <Art src={ART.game(id)} className={className} />;
}

export function TierBadge({ tier }: { tier: "GREEN" | "RED" | null | undefined }) {
  if (!tier) return null;
  return tier === "RED" ? <span className="badge badge-red">▲ Red</span> : <span className="badge badge-green">● Green</span>;
}

const FACE_EMOJI = ["😱", "🤪", "😏", "🥺", "😤", "🤓", "😴", "🤩", "😬", "🙃"];

export function ForfeitCard({ card, playerName, compact, emojiSeed = 0 }: { card: ForfeitDefinition; playerName?: string; compact?: boolean; emojiSeed?: number }) {
  const tier = card.tier.toLowerCase();
  const consent = card.tags.includes("PHYSICAL_CONTACT");
  return (
    <div className={`forfeit-card ${tier} flip-in`}>
      <div className="fc-tier">{card.tier === "RED" ? "▲ Red forfeit" : "● Green forfeit"}{card.tags.includes("ONGOING") ? " · until next turn" : ""}</div>
      <h2>{card.name}</h2>
      {card.id === "green_emoji_face" && <div className="fc-emoji">{FACE_EMOJI[emojiSeed % FACE_EMOJI.length]}</div>}
      <div className="fc-task">{card.task}</div>
      {!compact && card.instructionsForOthers && <div className="fc-others">Everyone else: {card.instructionsForOthers}</div>}
      {consent && <div className="consent-note">Consent required. {playerName ?? "The player"} can say no, and a different card is drawn. No penalty.</div>}
    </div>
  );
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

export function Die({ value, tumbling }: { value: number; tumbling?: boolean }) {
  return (
    <div className={`die ${tumbling ? "tumble" : ""}`} role="img" aria-label={`die showing ${value}`}>
      {[...Array(9).keys()].map((i) => (PIPS[value]?.includes(i) ? <div key={i} className="pip" /> : <div key={i} />))}
    </div>
  );
}
