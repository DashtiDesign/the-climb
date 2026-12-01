export type ForfeitTier = "GREEN" | "YELLOW" | "RED";

export interface ForfeitCard {
  id: string;
  name: string;
  tier: ForfeitTier;
  task: string;
  supplies: string[];
  guidance: string;
  ongoing: boolean;
  requiresConsent: boolean;
}

export interface ForfeitReminder {
  id: string;
  teamId: string;
  nominee: string;
  cardId: string;
  name: string;
}

export type ForfeitAction =
  | { type: "DRAW" | "REDRAW" | "WAIVE" }
  | { type: "COMPLETE"; nominee?: string; secondNominee?: string; consent?: boolean }
  | { type: "CHOOSE"; cardId: string }
  | { type: "END_REMINDER"; id: string };

export interface ForfeitView {
  status: "READY" | "CARD" | "CHILD" | "CHOICE" | "EMPTY" | "DONE";
  tier: ForfeitTier;
  teamId: string;
  card: ForfeitCard | null;
  parent: ForfeitCard | null;
  progress: { completed: number; total: number } | null;
  choices: ForfeitCard[];
}
