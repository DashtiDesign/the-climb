import type { ComponentType } from "react";
import type { MiniGameProps } from "./types";
import TapBlitz from "./TapBlitz";
import PerfectStop from "./PerfectStop";
import SwipeSequence from "./SwipeSequence";
import MemoryGrid from "./MemoryGrid";
import ColorTrap from "./ColorTrap";
import CatchChaos from "./CatchChaos";
import QuickMath from "./QuickMath";
import WordScramble from "./WordScramble";
import EmojiDecode from "./EmojiDecode";
import HigherLower from "./HigherLower";
import CopyTheBeat from "./CopyTheBeat";
import ShapeSort from "./ShapeSort";
import MajorityPractice from "./MajorityPractice";

/** Every enabled mini-game ID in content/minigames.json must have a component here. */
export const GAME_COMPONENTS: Record<string, ComponentType<MiniGameProps>> = {
  tap_blitz: TapBlitz,
  perfect_stop: PerfectStop,
  swipe_sequence: SwipeSequence,
  memory_grid: MemoryGrid,
  color_trap: ColorTrap,
  catch_chaos: CatchChaos,
  quick_math: QuickMath,
  word_scramble: WordScramble,
  emoji_decode: EmojiDecode,
  higher_lower: HigherLower,
  copy_the_beat: CopyTheBeat,
  shape_sort: ShapeSort,
  majority_mind: MajorityPractice,
};
