import { useState } from "react";
import { PAWN_COLORS, type Team } from "../../../shared/game-events";

export const colorHex = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.hex ?? "#ccc";
export const colorName = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.name ?? id;
export const animalName = (id: string) => PAWN_COLORS.find((c) => c.id === id)?.animal ?? "";
export const initial = (name: string) => name.trim().charAt(0).toUpperCase() || "?";
/** Generated art. Every image has a CSS fallback, so a missing file never breaks play. */
export const ART = {
  pawn: (color: string) => `/assets/pawns/${color}.webp`,
  tile: (tier: string) => `/assets/board/${tier.toLowerCase()}.webp`,
  logo: "/assets/ui/logo.webp",
  die: "/assets/ui/die.webp",
  trophy: "/assets/ui/trophy.webp",
  hero: "/assets/ui/hero.webp",
  /** Challenge format badge, one per approved format ID. */
  format: (id: string) => `/assets/formats/${id}.webp`,
  /** Forfeit deck back for GREEN, YELLOW or RED. */
  cardBack: (tier: string) => `/assets/ui/card-${tier.toLowerCase()}.webp`,
};

/** <img> that hides itself (or shows a fallback) if the file fails to load. */
export function Art({ src, alt = "", className, fallback = null, style }: { src: string; alt?: string; className?: string; fallback?: React.ReactNode; style?: React.CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return <img src={src} alt={alt} className={className} style={style} onError={() => setFailed(true)} draggable={false} />;
}

/** Round avatar: the player's plush character in their colour disc, initial as fallback. */
export function PawnDot({ p, size, off }: { p: Pick<Team, "name" | "color">; size?: "lg" | "xl"; off?: boolean }) {
  return (
    <span className={`avatar ${size ?? ""} ${off ? "off" : ""}`} style={{ ["--c" as string]: colorHex(p.color) }} aria-hidden>
      <Art src={ART.pawn(p.color)} fallback={initial(p.name)} />
    </span>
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
