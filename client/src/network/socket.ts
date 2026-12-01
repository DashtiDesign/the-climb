import { io, type Socket } from "socket.io-client";
import { useEffect, useRef, useState, useCallback } from "react";
import type { AckResponse, RoomSnapshot } from "../../../shared/game-events";

export type ConnStatus = "connecting" | "connected" | "disconnected";

export function makeIntentId(): string {
  // crypto.randomUUID is unavailable on plain-http LAN origins, so do not rely on it.
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function createSocket(): Socket {
  return io({ transports: ["websocket", "polling"], reconnectionDelay: 500, reconnectionDelayMax: 2000 });
}

export function emitAck<T = unknown>(socket: Socket, type: string, payload: object = {}, timeoutMs = 6000): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    if (!socket.connected) return resolve({ ok: false, error: "Not connected. Reconnecting..." });
    socket.timeout(timeoutMs).emit(type, payload, (err: unknown, res: AckResponse<T>) => {
      if (err) resolve({ ok: false, error: "No response from server. Try again." });
      else resolve(res ?? { ok: false, error: "Empty response" });
    });
  });
}

export interface RoomConnection {
  socket: Socket;
  status: ConnStatus;
  snapshot: RoomSnapshot | null;
  clockOffset: number; // serverNow - Date.now()
  lastError: string | null;
  send: (type: string, payload?: Record<string, unknown>) => Promise<AckResponse>;
  setSnapshot: (s: RoomSnapshot | null) => void;
}

/**
 * Owns one socket and keeps the latest authoritative snapshot. `onConnect` runs on every
 * (re)connect so callers can re-identify (host reclaim or player rejoin).
 */
export function useRoomConnection(onConnect: (socket: Socket) => void, existing?: Socket): RoomConnection {
  const socketRef = useRef<Socket>();
  if (!socketRef.current) socketRef.current = existing ?? createSocket();
  const socket = socketRef.current;
  const [status, setStatus] = useState<ConnStatus>(socket.connected ? "connected" : "connecting");
  const [snapshot, setSnapshotState] = useState<RoomSnapshot | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const onConnectRef = useRef(onConnect);
  onConnectRef.current = onConnect;
  const revRef = useRef(-1);

  const setSnapshot = useCallback((s: RoomSnapshot | null) => {
    revRef.current = s ? s.revision : -1;
    setSnapshotState(s);
  }, []);

  useEffect(() => {
    const handleConnect = () => {
      setStatus("connected");
      onConnectRef.current(socket);
    };
    const handleDisconnect = () => setStatus("disconnected");
    const handleSnapshot = (s: RoomSnapshot) => {
      // Rooms can be re-created (new code) so accept any revision for a different room.
      setSnapshotState((prev) => {
        if (prev && prev.roomCode === s.roomCode && s.revision < revRef.current) return prev;
        revRef.current = s.revision;
        setClockOffset(s.serverNow - Date.now());
        return s;
      });
    };
    const handleError = (e: { error: string }) => setLastError(e.error);
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleDisconnect);
    socket.on("room:snapshot", handleSnapshot);
    socket.on("room:error", handleError);
    if (socket.connected) handleConnect();
    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleDisconnect);
      socket.off("room:snapshot", handleSnapshot);
      socket.off("room:error", handleError);
    };
  }, [socket]);

  const send = useCallback(
    async (type: string, payload: Record<string, unknown> = {}) => {
      const res = await emitAck(socket, type, {
        intentId: makeIntentId(),
        roomCode: snapshot?.roomCode,
        revision: revRef.current,
        ...payload,
      });
      if (!res.ok) setLastError(res.error);
      return res;
    },
    [socket, snapshot?.roomCode]
  );

  return { socket, status, snapshot, clockOffset, lastError, send, setSnapshot };
}

/** Re-render on an interval, for countdowns. */
export function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
