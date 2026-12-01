import { io, type Socket } from "socket.io-client";
import { useEffect, useState } from "react";
import type { AckResponse } from "../../../shared/game-events";

export const createSocket = () => io({ autoConnect: false, transports: ["websocket", "polling"], reconnectionDelay: 500, reconnectionDelayMax: 2000 });
// getRandomValues also works on plain HTTP LAN origins.
export function makeIntentId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, "0")).join("");
}

export function emitAck<T = unknown>(socket: Socket, event: string, payload: object): Promise<AckResponse<T>> {
  return new Promise(resolve => {
    if (!socket.connected) return resolve({ ok: false, error: "Reconnecting to the room…" });
    socket.timeout(6000).emit(event, payload, (error: unknown, response: AckResponse<T>) =>
      resolve(error || !response ? { ok: false, error: "No response. Check the current turn before retrying." } : response));
  });
}

export function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}
