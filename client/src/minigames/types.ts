import type { Tier } from "../../../shared/renderer-contract";

export type Cfg = Record<string, number | string | boolean>;

export interface MiniGameProps {
  config: Cfg;
  difficulty: Tier;
  practice: boolean;
  reducedMotion: boolean;
  /** Short spectator-safe progress text, e.g. "7 / 12". Throttled by the runner. */
  onProgress: (text: string) => void;
  /** Call exactly once. Later calls are ignored. */
  onDone: (outcome: "SUCCESS" | "FAILURE", detail?: string) => void;
}

export const num = (c: Cfg, k: string, d: number) => (typeof c[k] === "number" ? (c[k] as number) : d);
export const str = (c: Cfg, k: string, d: string) => (typeof c[k] === "string" ? (c[k] as string) : d);

export function rand(n: number) {
  return Math.floor(Math.random() * n);
}
export function shuffle<T>(a: readonly T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
