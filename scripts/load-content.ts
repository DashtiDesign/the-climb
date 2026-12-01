import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateContent, type ContentBundle } from "../shared/content-schema";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "content");
const read = (f: string) => JSON.parse(readFileSync(join(root, f), "utf8"));

export function loadRawContent() {
  return {
    minigames: read("minigames.json"),
    forfeits: read("forfeits.json"),
    board: read("board.json"),
    majorityPrompts: read("majority-prompts.json"),
  };
}

export function loadContentOrThrow(): ContentBundle {
  const { errors, content } = validateContent(loadRawContent());
  if (errors.length || !content) throw new Error("Content validation failed:\n- " + errors.join("\n- "));
  return content;
}
