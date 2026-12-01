import { useEffect, useState } from "react";
import type { ForfeitDefinition, MiniGameDefinition } from "../../../shared/content-schema";

export interface ClientContent {
  minigames: MiniGameDefinition[];
  forfeits: ForfeitDefinition[];
}

let cache: Promise<ClientContent> | null = null;

export function loadContent(): Promise<ClientContent> {
  if (!cache)
    cache = fetch("/api/content")
      .then((r) => {
        if (!r.ok) throw new Error("content " + r.status);
        return r.json();
      })
      .catch((e) => {
        cache = null;
        throw e;
      });
  return cache;
}

export function useContent(): ClientContent | null {
  const [c, setC] = useState<ClientContent | null>(null);
  useEffect(() => {
    let alive = true;
    const attempt = () =>
      loadContent()
        .then((x) => alive && setC(x))
        .catch(() => alive && setTimeout(attempt, 1500));
    attempt();
    return () => {
      alive = false;
    };
  }, []);
  return c;
}

export function findGame(c: ClientContent | null, id: string | undefined) {
  return c?.minigames.find((g) => g.id === id);
}
export function findForfeit(c: ClientContent | null, id: string | null | undefined) {
  return c?.forfeits.find((f) => f.id === id);
}
