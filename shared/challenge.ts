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
}
