export type Session = { roomCode: string; token: string };
const key = (role: string) => "climb.v2." + role;
export function readSession(role: string): Session | null {
  try { return JSON.parse(sessionStorage.getItem(key(role)) || "null"); }
  catch { return null; }
}
export function saveSession(role: string, session: Session | null) {
  try {
    if (session) sessionStorage.setItem(key(role), JSON.stringify(session));
    else sessionStorage.removeItem(key(role));
  } catch { /* Session still runs when browser storage is unavailable. */ }
}
export const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
