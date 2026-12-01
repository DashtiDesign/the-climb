/** Session storage wrappers. Storage can throw in private modes, so everything is guarded. */
function get<T>(key: string): T | null {
  try {
    const v = sessionStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function set(key: string, value: unknown) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

export interface PlayerSession {
  roomCode: string;
  playerId: string;
  token: string;
}
export interface ScreenSession {
  roomCode: string;
  screenToken: string;
}

export const session = {
  getPlayer: () => get<PlayerSession>("climb.player"),
  setPlayer: (s: PlayerSession | null) => set("climb.player", s),
  getScreen: () => get<ScreenSession>("climb.screen"),
  setScreen: (s: ScreenSession | null) => set("climb.screen", s),
};

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
