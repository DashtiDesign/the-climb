import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../shared/game-events";
import { ART, Art, Die, colorHex, initial } from "./common";

/**
 * Tile centres in % of the big screen, laid over the island backdrop (bg/board.webp).
 * A winding climb from the start pad (bottom) to the crown (top), kept left of the side panel.
 */
export const TILE_POS: Array<[number, number]> = [
  [32, 80], [39, 80], [46, 79], [53, 77], [58, 72], [56, 65], [50, 62], [43, 61],
  [36, 61], [29, 60], [22, 58], [15, 54], [13, 47], [18, 42], [25, 41], [32, 41],
  [39, 41], [46, 40], [53, 38], [58, 33], [54, 28], [47, 27], [40, 27], [32, 26],
];
/** Things further down the screen are closer to the camera, so draw them larger. */
const depth = (y: number) => 0.8 + ((y - 26) / (80 - 26)) * 0.25;

/**
 * 2D board, the fallback whenever the 3D world is missing or fails. Same authoritative
 * state. Animates the latest move tile by tile only when it is observed live.
 */
export function Board2D({ snapshot, reason }: { snapshot: RoomSnapshot; reason?: string }) {
  const { board, players, activePlayerId, lastMove, phase, settings } = snapshot;
  const [anim, setAnim] = useState<{ playerId: string; tile: number } | null>(null);
  const seenMove = useRef<number | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const isFirst = first.current;
    first.current = false;
    if (phase !== "MOVING" || !lastMove || seenMove.current === lastMove.turnNumber) return;
    seenMove.current = lastMove.turnNumber;
    if (isFirst || settings.reducedMotion) return;
    let tile = lastMove.from;
    setAnim({ playerId: lastMove.playerId, tile });
    const t = setInterval(() => {
      tile++;
      if (tile >= lastMove.to) {
        clearInterval(t);
        setAnim(null);
      } else setAnim({ playerId: lastMove.playerId, tile });
    }, 380);
    return () => clearInterval(t);
  }, [phase, lastMove?.turnNumber]);

  const posOf = (id: string, real: number) => (anim && anim.playerId === id ? anim.tile : real);
  const landing = ["MOVING", "MINIGAME_BRIEF", "MINIGAME_ACTIVE"].includes(phase) && lastMove && !anim ? lastMove.to : -1;

  // Fan out pawns that share a tile.
  const byTile = new Map<number, string[]>();
  for (const p of players) {
    const t = posOf(p.id, p.tileIndex);
    byTile.set(t, [...(byTile.get(t) ?? []), p.id]);
  }

  return (
    <>
      <div className="board2d" aria-label="game board">
        <svg className="board-path" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={TILE_POS.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="0.7" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 8 }} />
        </svg>
        {board.map((tier, i) => {
          const [x, y] = TILE_POS[i];
          const big = tier === "START" || tier === "FINISH";
          return (
            <div key={i} className={`tile2d ${i === landing ? "landing" : ""}`} style={{ left: `${x}%`, top: `${y}%`, ["--w" as string]: `${6.6 * depth(y) * (big ? 1.3 : 1)}vw`, zIndex: Math.round(y) }}>
              <Art src={ART.tile(tier)} className="tile-img" fallback={<div className="tile-img" style={{ height: "4vw", borderRadius: 12, background: tier === "RED" ? "var(--red)" : tier === "GREEN" ? "var(--green)" : "var(--gold)" }} />} />
              {!big && <span className="tnum" aria-label={`tile ${i} ${tier.toLowerCase()}`}>{i}</span>}
            </div>
          );
        })}
        {players.map((p) => {
          const t = posOf(p.id, p.tileIndex);
          const [x, y] = TILE_POS[t];
          const group = byTile.get(t) ?? [p.id];
          const k = group.indexOf(p.id);
          const spread = (k - (group.length - 1) / 2) * 2.1;
          const isActive = p.id === activePlayerId;
          return (
            <div
              key={p.id}
              className={`pawn2d ${isActive ? "active" : ""} ${p.connected ? "" : "off"}`}
              style={{ left: `${x + spread}%`, top: `${y + (k % 2) * 1.2}%`, ["--h" as string]: `${10.5 * depth(y)}vh`, zIndex: 100 + Math.round(y) + (isActive ? 50 : 0) }}
              title={p.name}
            >
              {isActive && <span className="name-tag">{p.name}</span>}
              <Art src={ART.pawn(p.color)} alt={p.name} fallback={<span className="fallback" style={{ background: colorHex(p.color) }}>{initial(p.name)}</span>} />
            </div>
          );
        })}
      </div>
      <DieOverlay snapshot={snapshot} />
      {phase === "GAME_OVER" && snapshot.winnerId && !settings.reducedMotion && <Confetti />}
      <div className="board-fallback-tag">2D board{reason ? ` · ${reason}` : ""}</div>
    </>
  );
}

function DieOverlay({ snapshot }: { snapshot: RoomSnapshot }) {
  const { phase, diceResult, settings } = snapshot;
  const [face, setFace] = useState(1);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (phase !== "ROLLING" || !diceResult) return;
    setSettled(false);
    if (settings.reducedMotion) {
      setFace(diceResult);
      setSettled(true);
      return;
    }
    const spin = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 90);
    const stop = setTimeout(() => { clearInterval(spin); setFace(diceResult); setSettled(true); }, 1200);
    return () => { clearInterval(spin); clearTimeout(stop); };
  }, [phase, diceResult, snapshot.turnNumber]);
  if (phase !== "ROLLING" || !diceResult) return null;
  return (
    <div className="die-overlay">
      <Die value={settled ? diceResult : face} tumbling={!settled} />
    </div>
  );
}

export function Confetti() {
  const colors = ["#2fd36b", "#ff4766", "#ffc531", "#45b4ff", "#8b5cf6", "#ff7ac8"];
  return (
    <div className="confetti" aria-hidden>
      {[...Array(44).keys()].map((i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 10) * 0.3}s`, animationDuration: `${2.5 + (i % 5) * 0.4}s` }} />
      ))}
    </div>
  );
}
