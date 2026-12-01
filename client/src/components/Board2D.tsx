import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../shared/game-events";
import { Die, colorHex, initial } from "./common";

/** Serpentine 8 x 3 layout: row 0 left to right at the bottom, climbing upward. */
function tilePos(i: number) {
  const row = Math.floor(i / 8);
  const colInRow = i % 8;
  const col = row % 2 === 0 ? colInRow : 7 - colInRow;
  return { gridRow: 3 - row, gridColumn: col + 1 };
}

/**
 * 2D fallback board. Same authoritative state as the 3D world. Animates the latest move
 * step by step only when it is observed live, otherwise snaps.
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
  const landing = (phase === "MINIGAME_BRIEF" || phase === "MINIGAME_ACTIVE" || phase === "MOVING") && lastMove ? lastMove.to : -1;

  return (
    <>
      <div className="board2d" aria-label="game board">
        {board.map((tier, i) => {
          const here = players.filter((p) => posOf(p.id, p.tileIndex) === i);
          return (
            <div key={i} className={`tile2d ${tier} ${i === landing && !anim ? "landing" : ""}`} style={tilePos(i)}>
              <span className="tnum">{tier === "START" ? "START" : tier === "FINISH" ? "👑" : i}</span>
              {tier === "GREEN" && <span className="ticon" aria-label="green">●</span>}
              {tier === "RED" && <span className="ticon" aria-label="red">▲</span>}
              <div className="tile-pawns">
                {here.map((p) => (
                  <span
                    key={p.id}
                    className={`pawn2d ${p.id === activePlayerId ? "active" : ""} ${p.connected ? "" : "off"}`}
                    style={{ background: colorHex(p.color) }}
                    title={p.name}
                  >
                    {initial(p.name)}
                  </span>
                ))}
              </div>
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

function Confetti() {
  const colors = ["#39ff88", "#ff3b5c", "#ffc83d", "#4fc3ff", "#b57bff"];
  return (
    <div className="confetti" aria-hidden>
      {[...Array(40).keys()].map((i) => (
        <i key={i} style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], animationDelay: `${(i % 10) * 0.3}s`, animationDuration: `${2.5 + (i % 5) * 0.4}s` }} />
      ))}
    </div>
  );
}
