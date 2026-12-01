export type ChallengeId = 'same_brain' | 'wavelength' | 'quickfire' | 'word_chain' | 'charades' | 'taboo' | 'trivia' | 'zoomed_in' | 'the_connection' | 'closest_wins' | 'the_auction' | 'category_battle' | 'higher_lower';

export interface ChallengeView {
  id: ChallengeId;
  name: string;
  rules: string;
  goal: string;
  prompt: string;
  items: string[];
  progress: string;
  reveal: string | null;
  image: { src: string; scale: number; focusX: number; focusY: number } | null;
  durationSeconds: number | null;
  scale: { left: string; right: string; guess: number | null; target: number | null } | null;
  /** Result of the question just answered, kept on screen after the game moves on. */
  previous: string | null;
  /** Bumps each time the host scores an answer, so the TV can play a soft ding or bonk once. */
  cue: { seq: number; kind: "correct" | "wrong" } | null;
}

export interface ChallengeAction { action: string; value?: number }
export interface ChallengeControl {
  action: string;
  label: string;
  input?: 'number';
  min?: number;
  max?: number;
}
export interface ChallengePrivate {
  clue: string | null;
  notes: string | null;
  controls: ChallengeControl[];
  /** What the counters say the result is. A hint only: the host still presses Pass or Fail. */
  suggested: "SUCCESS" | "FAILURE" | null;
}
