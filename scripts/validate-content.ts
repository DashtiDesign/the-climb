import { validateContent } from "../shared/content-schema";
import { loadRawContent } from "./load-content";

const { errors, content } = validateContent(loadRawContent());
if (errors.length) {
  console.error("Content validation FAILED:\n- " + errors.join("\n- "));
  process.exit(1);
}
const g = content!.forfeits.filter((f) => f.tier === "GREEN").length;
const r = content!.forfeits.filter((f) => f.tier === "RED").length;
console.log(`Content OK: ${content!.minigames.length} mini-games, ${g} Green forfeits, ${r} Red forfeits, 24-tile board.`);
