import { useEffect, useMemo, useRef, useState } from "react";
import type { RoomSnapshot } from "../../../shared/game-events";
import { BIOMES, STANDARD_BOARD } from "../../../shared/board";
import type { BiomeId, TileKind, WorldBoard } from "../../../shared/renderer-contract";
import { ART, Art, Die, colorHex, initial } from "./common";
import cameras from "./biome-cameras.json";
import "./board-map.css";

const terrain: Record<BiomeId, [string, string]> = {
  MEADOWS: ["#b2df79", "#75a966"], DESERT: ["#edc281", "#cc9061"],
  JUNGLE: ["#8ec784", "#519c7e"], SNOW: ["#dff6f4", "#a2bdce"],
  VOLCANO: ["#bb9899", "#816d85"], SKY_KINGDOM: ["#d7e9c9", "#a4a2c8"],
};
const pads: Record<TileKind, string> = { START: "#5da7d1", GREEN: "#44a878", YELLOW: "#e4b33b", RED: "#ec7565", FINISH: "#846ea6" };
const marks: Record<TileKind, string> = { START: "⚑", GREEN: "●", YELLOW: "■", RED: "▲", FINISH: "★" };

type Region = BiomeId | "overview";
const viewWidth = 1600, viewHeight = 900;

function mapPoints(board: WorldBoard, region: Region, illustrated: boolean) {
  if (illustrated) {
    const [xx,xy,xz,x0,yx,yy,yz,y0] = cameras[region];
    return board.positions.map(p => ({
      x: (xx*p.x + xy*p.y + xz*p.z + x0 + 1) * viewWidth / 2,
      y: (1 - yx*p.x - yy*p.y - yz*p.z - y0) * viewHeight / 2,
    }));
  }
  // A saved custom layout can always render a schematic from its own points.
  const local = board.positions.filter(p => region === "overview" || p.biome === region);
  const xs = local.map(p => p.x), zs = local.map(p => p.z - .6*p.y);
  const minX = Math.min(...xs), minZ = Math.min(...zs);
  const dx = Math.max(...xs)-minX || 1, dz = Math.max(...zs)-minZ || 1;
  return board.positions.map(p => ({x: 95+(p.x-minX)/dx*740, y: 180+(p.z-.6*p.y-minZ)/dz*445}));
}

export function Board2D({ snapshot, reason, connected = true }: { snapshot: RoomSnapshot; reason?: string; connected?: boolean }) {
  const { board, teams, activeTeamId, lastMove, phase, settings } = snapshot;
  const standardGeometry = useMemo(() => board.positions.length === STANDARD_BOARD.positions.length &&
    board.positions.every((p, i) => {
      const q = STANDARD_BOARD.positions[i];
      return p.x === q.x && p.y === q.y && p.z === q.z && p.biome === q.biome;
    }), [board]);
  const [missingImages, setMissingImages] = useState<Region[]>([]);
  const [anim, setAnim] = useState<{ teamId: string; tile: number } | null>(null);
  const seen = useRef(new Set(lastMove ? [lastMove.id] : []));
  const synced = useRef(connected);

  useEffect(() => {
    setAnim(null);
    if (!connected) { synced.current = false; return; }
    if (!synced.current) {
      synced.current = true;
      if (lastMove) seen.current.add(lastMove.id);
      return;
    }
    if (!lastMove || seen.current.has(lastMove.id)) return;
    seen.current.add(lastMove.id);
    const delta = Math.sign(lastMove.to - lastMove.from);
    if (!delta || !lastMove.durationMs || settings.reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let tile = lastMove.from;
    setAnim({ teamId: lastMove.teamId, tile });
    const t = setInterval(() => {
      tile += delta;
      if (tile === lastMove.to) { clearInterval(t); setAnim(null); }
      else setAnim({ teamId: lastMove.teamId, tile });
    }, lastMove.durationMs / Math.abs(lastMove.to - lastMove.from));
    return () => clearInterval(t);
  }, [lastMove?.id, settings.reducedMotion, connected]);

  const tileOf = (id: string, tile: number) => anim?.teamId === id ? anim.tile : tile;
  const focused = teams.find(t => t.id === (phase === "GAME_OVER" ? snapshot.winnerId ?? activeTeamId : activeTeamId));
  const region: Region = phase === "LOBBY" || !focused ? "overview" : board.positions[tileOf(focused.id,focused.tileIndex)].biome;
  const overview = region === "overview";
  const illustrated = standardGeometry && !missingImages.includes(region);
  const points = useMemo(() => mapPoints(board, region, illustrated), [board,region,illustrated]);
  const indexes = board.tiles.flatMap((_,i) => overview || board.positions[i].biome === region ? [i] : []);
  const regionName = BIOMES.find(b => b.id === region)?.name;
  const radius = overview ? 10 : 22;
  return (
    <div className="board2d climb-map" aria-label="game board" data-region={region}>
      <div className="climb-map-region">
        <svg className="climb-map-chart" viewBox="0 0 1600 900" preserveAspectRatio="xMinYMid slice"
          role="img" aria-label={overview ? "Six-biome trail from Start to Sky Kingdom" : regionName + " trail"}>
          {illustrated && <image key={region} href={'/assets/biomes/' + region.toLowerCase() + '.webp'}
            width={viewWidth} height={viewHeight} onError={() => setMissingImages(prev => [...prev, region])}/>}
          {!illustrated && BIOMES.map(b => {
            const local = indexes.filter(i => board.positions[i].biome === b.id);
            if (!local.length) return null;
            return <polyline key={b.id} points={local.map(i => points[i].x + ',' + points[i].y).join(' ')}
              fill="none" stroke={terrain[b.id][0]} strokeWidth={overview ? 36 : 90}
              strokeLinejoin="round" strokeLinecap="round"/>;
          })}
          <polyline points={indexes.map(i => points[i].x + ',' + points[i].y).join(' ')}
            fill="none" stroke="#f5dfac" strokeWidth={overview ? 3 : 6} strokeLinejoin="round"/>
          {indexes.map(i => {
            const p = points[i], tier = board.tiles[i], big = tier === "START" || tier === "FINISH";
            return <g key={i} transform={'translate(' + p.x + ' ' + p.y + ')'} aria-label={'Tile ' + i + ' ' + tier}>
              <ellipse cy={overview ? 2 : 4} rx={radius+2} ry={radius*.70} fill="#76674f"/>
              <ellipse rx={radius+2} ry={radius*.70} fill={pads[tier]} stroke="#fff6d9" strokeWidth={overview ? 1.8 : 3}/>
              <text textAnchor="middle" y={radius*.23} className="climb-map-tile" style={{fontSize: radius*.78}}>
                {big ? marks[tier] : marks[tier]+i}
              </text>
            </g>;
          })}
          {teams.map(team => {
            const tile = tileOf(team.id,team.tileIndex);
            if (!overview && board.positions[tile].biome !== region) return null;
            const peers = teams.filter(t => tileOf(t.id,t.tileIndex) === tile);
            const rank = peers.findIndex(t => t.id === team.id);
            const cols = Math.min(4,peers.length), row = Math.floor(rank/cols);
            const size = (overview ? 27 : 63) * (peers.length > 2 ? .70 : 1);
            const groupWidth = Math.min(cols,peers.length-row*cols);
            const x = points[tile].x + (rank%cols-(groupWidth-1)/2)*size*.82;
            const y = points[tile].y - size*.59 - row*size*.77;
            return <g key={team.id} transform={'translate('+x+' '+y+')'}>
              <title>{team.name + ' · Tile ' + tile}</title>
              <g className={!overview && !settings.reducedMotion ? 'map-mascot ' + region.toLowerCase() : undefined}>
                <circle r={size*.48} fill={colorHex(team.color)} stroke={team.id === activeTeamId ? '#ffde75' : '#fff'} strokeWidth="3"/>
                <foreignObject x={-size/2} y={-size/2} width={size} height={size}>
                  <Art src={ART.pawn(team.color)} alt={team.name} className="climb-map-pawn" fallback={<b>{initial(team.name)}</b>}/>
                </foreignObject>
              </g>
            </g>;
          })}
        </svg>
      </div>
      {phase === "ROLL_ACCEPTED" && snapshot.diceResult && <div className="die-overlay"><Die value={snapshot.diceResult}/></div>}
      {phase === "GAME_OVER" && snapshot.winnerId && !settings.reducedMotion && <Confetti />}
      <div className="board-fallback-tag" title={reason}>2D board</div>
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
