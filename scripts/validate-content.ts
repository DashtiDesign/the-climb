import { STANDARD_BOARD, BIOMES } from "../shared/board";
import { validateForfeitCatalog } from "../shared/forfeit-content";
import { validateChallenges, challengePackCount } from "../server/challenges";
import cards from "../content/forfeits.json";

const approved = validateForfeitCatalog(cards);
const errors = validateChallenges();
const { tiles, finishIndex, tileCount, positions } = STANDARD_BOARD;
if (finishIndex !== 48 || tileCount !== finishIndex + 1 || positions.length !== tileCount || tiles.length !== tileCount)
  errors.push("Board must map all 49 positions including start and finish.");
if (tiles[0] !== "START" || tiles[finishIndex] !== "FINISH") errors.push("Board boundaries are invalid.");
for (const [tier, count] of [["GREEN",15],["YELLOW",16],["RED",16]] as const)
  if (tiles.filter(tile => tile === tier).length !== count) errors.push("Invalid board distribution for " + tier);
if (new Set(positions.map(p => p.biome)).size !== BIOMES.length) errors.push("Missing biome.");
if (errors.length) throw new Error(errors.join("\n"));
console.log(`Validated 13 social formats, ${challengePackCount} packs, ${approved.length} forfeits and ${tileCount} board positions.`);
