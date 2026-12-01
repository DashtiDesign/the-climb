import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import type { RoomSnapshot, HostSnapshot, AckResponse } from "../../../shared/game-events";
import { createSocket, emitAck, makeIntentId } from "./socket";
import { saveSession, readSession, type Session } from "../state/session";
import { soundboard } from "../state/audio";

type Role = "host" | "tv";
type Presence = { hostPaired: boolean; hostOnline: boolean; credential: string | null };

export function useSocialRoom(role: Role) {
  const transport = useRef<Socket | null>(null);
  const identity = useRef(readSession(role));
  const current = useRef<RoomSnapshot | null>(null);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [privateState, setPrivate] = useState<HostSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const [info, setInfo] = useState<Presence>({ hostPaired: false, hostOnline: false, credential: null });
  const [origin, setOrigin] = useState(location.origin);
  const routeCode = location.pathname.split("/")[2]?.toUpperCase() || "";
  const remember = useCallback((s: Session | null) => { identity.current = s; saveSession(role, s); }, [role]);

  const pair = useCallback(async (code: string, credential: string): Promise<AckResponse> => {
    const socket = transport.current;
    if (!socket?.connected) return { ok: false, error: "Waiting for connection." };
    const roomCode = code.trim().toUpperCase();
    const existing = identity.current;
    const token = existing?.roomCode === roomCode ? existing.token : makeIntentId();
    // Holding this before the claim also recovers when the successful acknowledgement is lost.
    remember({ roomCode, token });
    const response = await emitAck(socket, "host:pair", { roomCode, token, credential: credential.trim() });
    if (response.ok) {
      history.replaceState(null, "", "/host/" + roomCode);
      setError(null);
    } else {
      // Retain an existing controller when an explicitly rejected claim was for another room.
      if (response.error.startsWith("Pairing link") || response.error.startsWith("Could not save"))
        remember(existing);
      setError(response.error);
    }
    return response;
  }, [remember]);

  useEffect(() => {
    if (role !== "tv") return;
    fetch("/api/info").then(r => r.json()).then(data => {
      const url = new URL(location.origin);
      if (data.publicUrl) setOrigin(new URL(data.publicUrl).origin);
      else if (["localhost","127.0.0.1","[::1]"].includes(url.hostname) && data.lanAddresses?.[0]) {
        url.hostname = data.lanAddresses[0]; setOrigin(url.origin);
      }
    }).catch(() => {});
  }, [role]);

  useEffect(() => {
    const socket = createSocket();
    transport.current = socket;
    function receive(s: RoomSnapshot) {
      if (current.current?.roomCode === s.roomCode && current.current.revision > s.revision) return;
      current.current = s;
      setSnapshot(s);
      setClockOffset(s.serverNow - Date.now());
    }
    socket.on("room:snapshot", receive);
    socket.on("room:private", (s: HostSnapshot) => { receive(s); if (current.current === s) setPrivate(s); });
    socket.on("room:pairing", setInfo);
    if (role === "tv") socket.on("room:sound", (p: { name?: string }) => { if (p?.name && soundboard[p.name]) soundboard[p.name](); });
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    socket.on("connect", async () => {
      setConnected(true);
      setError(null);
      const credential = new URLSearchParams(location.hash.slice(1)).get("pair");
      const saved = identity.current;
      if (saved && (role === "tv" || !routeCode || saved.roomCode === routeCode)) {
        const res = await emitAck(socket, "room:resume", { ...saved, role });
        if (!socket.connected) return;
        if (res.ok) {
          if (role === "host" && credential) history.replaceState(null, "", "/host/" + saved.roomCode);
          return;
        }
        // A temporary outage must never replace a live TV session with a new game.
        if (!res.error.includes("session has expired")) { setError(res.error); return; }
        remember(null);
        if (role === "host" && !credential) { setError(res.error); return; }
      }
      if (role === "tv") {
        const result = await emitAck<Session>(socket, "screen:create", {});
        if (result.ok && result.data) remember(result.data);
        else if (!result.ok) setError(result.error);
      } else if (routeCode && credential) await pair(routeCode, credential);
    });
    socket.connect();
    return () => { socket.removeAllListeners(); socket.disconnect(); transport.current = null; };
  }, [role, routeCode, remember, pair]);

  const send = useCallback(async (type: string, payload: Record<string, unknown> = {}): Promise<AckResponse> => {
    if (role !== "host" || !transport.current?.connected || !current.current)
      return { ok: false, error: "Connect the host to this room first." };
    const result = await emitAck(transport.current, "host:command", {
      intentId: makeIntentId(), revision: current.current.revision, command: { ...payload, type }
    });
    setError(result.ok ? null : result.error);
    return result;
  }, [role]);

  const playSound = useCallback(async (name: string) => {
    if (role !== "host" || !transport.current?.connected) return;
    await emitAck(transport.current, "host:sound", { name });
  }, [role]);

  const roomCode = snapshot?.roomCode || routeCode;
  const path = info.credential && roomCode ? "/host/" + roomCode + "#pair=" + info.credential : null;
  return { snapshot, privateState, connected, error, roomCode, clockOffset, pair, send, playSound,
    hostOnline: info.hostOnline, hostPaired: info.hostPaired,
    pairingUrl: path && origin + path, localPairingUrl: path && location.origin + path };
}
