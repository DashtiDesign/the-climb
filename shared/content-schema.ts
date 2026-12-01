import { z } from "zod";

const snakeId = z.string().regex(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/, "IDs must be lowercase snake_case");
const configValue = z.union([z.number(), z.string(), z.boolean()]);

export const MiniGameDefinitionSchema = z.object({
  id: snakeId,
  name: z.string().min(1),
  enabled: z.boolean(),
  minPlayers: z.number().int().min(1).max(8),
  maxDurationMs: z.number().int().min(1000).max(30000),
  instructions: z.string().min(1),
  practiceHint: z.string().min(1),
  spectatorText: z.string().min(1),
  controls: z.array(z.enum(["TAP", "SWIPE", "DRAG", "CHOICE", "GROUP_VOTE"])).min(1),
  greenConfig: z.record(configValue),
  redConfig: z.record(configValue),
  assetRefs: z.array(z.string()),
  accessibility: z.object({
    colorIndependent: z.boolean(),
    audioOptional: z.boolean(),
    reducedMotionSafe: z.boolean(),
  }),
});
export type MiniGameDefinition = z.infer<typeof MiniGameDefinitionSchema>;

export const ForfeitTagSchema = z.enum(["SOCIAL", "PERFORMANCE", "QUESTION", "PHYSICAL_CONTACT", "ONGOING"]);
export type ForfeitTag = z.infer<typeof ForfeitTagSchema>;

export const ForfeitDefinitionSchema = z.object({
  id: snakeId,
  name: z.string().min(1),
  tier: z.enum(["GREEN", "RED"]),
  task: z.string().min(1),
  status: z.enum(["CONFIRMED", "PROPOSED"]),
  estimatedSeconds: z.number().int().min(0),
  tags: z.array(ForfeitTagSchema),
  instructionsForOthers: z.string().optional(),
  enabledByDefault: z.boolean(),
});
export type ForfeitDefinition = z.infer<typeof ForfeitDefinitionSchema>;

export const BoardSchema = z.object({
  tileCount: z.literal(24),
  tiles: z.array(z.enum(["START", "GREEN", "RED", "FINISH"])).length(24),
});
export type BoardDefinition = z.infer<typeof BoardSchema>;

export const MajorityPromptSchema = z.object({
  question: z.string().min(1),
  a: z.string().min(1),
  b: z.string().min(1),
});
export type MajorityPrompt = z.infer<typeof MajorityPromptSchema>;

export const EXCLUDED_CONTENT = [/devil'?s\s+sandwich/i];
export const UNSAFE_CONTENT = [/alcohol|beer|vodka|shot of|drink up|chug/i, /post (it )?(on|to) (social|instagram|tiktok|twitter|x\b)/i, /\b(dm|direct message|private message)s?\b/i];

export interface ContentBundle {
  minigames: MiniGameDefinition[];
  forfeits: ForfeitDefinition[];
  board: BoardDefinition;
  majorityPrompts: MajorityPrompt[];
}

/** Returns a list of human-readable problems. Empty list means valid. */
export function validateContent(raw: {
  minigames: unknown;
  forfeits: unknown;
  board: unknown;
  majorityPrompts: unknown;
}): { errors: string[]; content?: ContentBundle } {
  const errors: string[] = [];
  const mg = z.array(MiniGameDefinitionSchema).safeParse(raw.minigames);
  const ff = z.array(ForfeitDefinitionSchema).safeParse(raw.forfeits);
  const bd = BoardSchema.safeParse(raw.board);
  const mp = z.array(MajorityPromptSchema).min(3).safeParse(raw.majorityPrompts);
  if (!mg.success) errors.push("minigames.json: " + mg.error.message);
  if (!ff.success) errors.push("forfeits.json: " + ff.error.message);
  if (!bd.success) errors.push("board.json: " + bd.error.message);
  if (!mp.success) errors.push("majority-prompts.json: " + mp.error.message);
  if (errors.length) return { errors };
  const minigames = mg.data!;
  const forfeits = ff.data!;
  const board = bd.data!;

  const enabledGames = minigames.filter((g) => g.enabled);
  if (enabledGames.length !== 13) errors.push(`Expected exactly 13 enabled mini-games, found ${enabledGames.length}`);
  const green = forfeits.filter((f) => f.enabledByDefault && f.tier === "GREEN");
  const red = forfeits.filter((f) => f.enabledByDefault && f.tier === "RED");
  if (green.length !== 13) errors.push(`Expected exactly 13 enabled Green forfeits, found ${green.length}`);
  if (red.length !== 13) errors.push(`Expected exactly 13 enabled Red forfeits, found ${red.length}`);

  const ids = [...minigames.map((g) => g.id), ...forfeits.map((f) => f.id)];
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) errors.push(`Duplicate IDs: ${[...new Set(dupes)].join(", ")}`);

  const allText = JSON.stringify({ minigames, forfeits, majorityPrompts: mp.data });
  for (const re of EXCLUDED_CONTENT) if (re.test(allText)) errors.push(`Excluded content found: ${re}`);
  for (const f of forfeits) {
    const text = `${f.name} ${f.task} ${f.instructionsForOthers ?? ""}`;
    for (const re of UNSAFE_CONTENT) if (re.test(text)) errors.push(`Forfeit ${f.id} matches unsafe pattern ${re}`);
    if (f.tags.includes("PHYSICAL_CONTACT") && !/only if you (explicitly )?agree/i.test(f.task))
      errors.push(`Forfeit ${f.id} involves physical contact but lacks "only if you agree" consent wording`);
  }

  // Board shape
  if (board.tiles[0] !== "START") errors.push("Tile 0 must be START");
  if (board.tiles[23] !== "FINISH") errors.push("Tile 23 must be FINISH");
  const mid = board.tiles.slice(1, 23);
  const g = mid.filter((t) => t === "GREEN").length;
  const r = mid.filter((t) => t === "RED").length;
  if (g !== 14 || r !== 8) errors.push(`Tiles 1-22 must be 14 Green and 8 Red, found ${g} Green and ${r} Red`);
  let run = 0;
  for (const t of mid) {
    run = t === "RED" ? run + 1 : 0;
    if (run > 2) {
      errors.push("More than two consecutive Red tiles");
      break;
    }
  }

  // Asset refs must declare a fallback (all MVP assets are optional)
  for (const gdef of minigames)
    for (const ref of gdef.assetRefs)
      if (!ref.startsWith("/assets/")) errors.push(`Mini-game ${gdef.id} asset ${ref} must live under /assets/`);

  return { errors, content: errors.length ? undefined : { minigames, forfeits, board, majorityPrompts: mp.data! } };
}
