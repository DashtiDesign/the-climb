import express from "express";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server, type Socket } from "socket.io";
import { BUILD_VERSION, MIN_PLAYERS_DEFAULT, PAWN_COLORS, type PawnColorId } from "../shared/game-events";
import { loadContentOrThrow } from "../scripts/load-content";
import { Room, type Actor } from "./room";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const MIN_PLAYERS = Number(process.env.MIN_PLAYERS ?? MIN_PLAYERS_DEFAULT);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");

const content = loadContentOrThrow();
const rooms = new Map<string, Room>();

const app = express();
const http = createServer(app);
const io = new Server(http, { cors: { origin: true }, pingInterval: 5000, pingTimeout: 8000 });

function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  return out;
}

app.get("/api/info", (_req, res) => {
  res.json({
    buildVersion: BUILD_VERSION,
    port: PORT,
    lanAddresses: lanAddresses(),
    publicUrl: process.env.PUBLIC_URL ?? null,
    minPlayers: MIN_PLAYERS,
    content: {
      minigames: content.minigames.length,
      green: content.forfeits.filter((f) => f.tier === "GREEN").length,
      red: content.forfeits.filter((f) => f.tier === "RED").length,
    },
  });
});

// Content for clients (mini-game configs and forfeit text). Read-only.
app.get("/api/content", (_req, res) => {
  res.json({ minigames: content.minigames, forfeits: content.forfeits, board: content.board });
});

app.get("/api/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));

if (existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: "1h" }));
  app.get(/^(?!\/(api|socket\.io)).*/, (_req, res) => res.sendFile(join(DIST, "index.html")));
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode(): string {
  for (;;) {
    let c = "";
    for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}

function broadcast(room: Room) {
  io.to(room.code).emit("room:snapshot", room.snapshot());
}

type SocketData = { roomCode?: string; role?: "screen" | "player" | "watch"; playerId?: string };
const data = (s: Socket) => s.data as SocketData;
type Ack = (r: unknown) => void;
const safeAck = (ack: unknown): Ack => (typeof ack === "function" ? (ack as Ack) : () => {});

const GAME_INTENTS = [
  "player:ready",
  "player:request-pause",
  "host:settings",
  "host:kick",
  "host:transfer",
  "game:start",
  "turn:roll",
  "host:roll-for-player",
  "minigame:start",
  "minigame:input",
  "minigame:result",
  "forfeit:accept",
  "host:complete-forfeit",
  "host:skip-content",
  "host:retry-minigame",
  "host:skip-turn",
  "host:pause",
  "host:resume",
  "host:play-again",
  "host:end-game",
  "host:continue-for-fun",
  "host:debug",
] as const;

io.on("connection", (socket) => {
  const attach = (room: Room, role: SocketData["role"], playerId?: string) => {
    const d = data(socket);
    if (d.roomCode && d.roomCode !== room.code) socket.leave(d.roomCode);
    d.roomCode = room.code;
    d.role = role;
    d.playerId = playerId;
    socket.join(room.code);
    socket.emit("room:snapshot", room.snapshot());
  };

  // The big screen (TV browser) creates the room with zero input and only displays.
  socket.on("screen:create", (_p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const code = newCode();
    const room = new Room(code, content, broadcast, undefined, undefined, MIN_PLAYERS);
    rooms.set(code, room);
    attach(room, "screen");
    room.setScreenStatus({ connected: true });
    console.log(`[room ${code}] created by big screen`);
    ack({ ok: true, data: { roomCode: code, screenToken: room.screenToken } });
  });

  socket.on("screen:reclaim", (p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const room = rooms.get(String(p?.roomCode ?? "").toUpperCase());
    if (!room || room.screenToken !== p?.screenToken) return ack({ ok: false, error: "Room not found. The server may have restarted." });
    attach(room, "screen");
    room.setScreenStatus({ connected: true });
    ack({ ok: true, data: { roomCode: room.code, screenToken: room.screenToken } });
  });

  socket.on("screen:status", (p) => {
    const d = data(socket);
    const room = rooms.get(d.roomCode ?? "");
    if (!room || d.role !== "screen") return;
    const renderer = ["loading", "3d", "2d"].includes(p?.renderer) ? p.renderer : "unknown";
    room.setScreenStatus({ renderer, detail: String(p?.detail ?? "").slice(0, 120) });
  });

  socket.on("room:watch", (p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const room = rooms.get(String(p?.roomCode ?? "").toUpperCase());
    if (!room) return ack({ ok: false, error: "Room not found." });
    attach(room, "watch");
    ack({ ok: true });
  });

  socket.on("room:colors", (p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const room = rooms.get(String(p?.roomCode ?? "").toUpperCase());
    if (!room) return ack({ ok: false, error: "No room with that code. Check the TV." });
    ack({ ok: true, data: { taken: room.takenColors(), phase: room.getPhase() } });
  });

  socket.on("room:join", (p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const room = rooms.get(String(p?.roomCode ?? "").toUpperCase());
    if (!room) return ack({ ok: false, error: "No room with that code. Check the TV." });
    const color = String(p?.color ?? "") as PawnColorId;
    if (!PAWN_COLORS.some((c) => c.id === color)) return ack({ ok: false, error: "Pick a pawn colour." });
    const r = room.join(String(p?.name ?? ""), color);
    if (!r.ok) return ack(r);
    attach(room, "player", r.data!.playerId);
    ack({ ok: true, data: { roomCode: room.code, ...r.data } });
  });

  socket.on("room:rejoin", (p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const room = rooms.get(String(p?.roomCode ?? "").toUpperCase());
    if (!room) return ack({ ok: false, error: "Room not found. The server may have restarted." });
    const r = room.rejoin(String(p?.playerId ?? ""), String(p?.token ?? ""));
    if (!r.ok) return ack(r);
    attach(room, "player", r.data!.playerId);
    ack({ ok: true, data: { roomCode: room.code, ...r.data } });
  });

  socket.on("room:debug-log", (_p, ackRaw) => {
    const ack = safeAck(ackRaw);
    const d = data(socket);
    const room = rooms.get(d.roomCode ?? "");
    if (!room || d.role !== "player" || !room.isHost(d.playerId)) return ack({ ok: false, error: "Host only." });
    ack({
      ok: true,
      data: {
        buildVersion: BUILD_VERSION,
        roomCode: room.code,
        createdAt: new Date(room.createdAt).toISOString(),
        seed: room.rng.seed,
        snapshot: room.snapshot(),
        log: room.log,
      },
    });
  });

  for (const type of GAME_INTENTS) {
    socket.on(type, (payload, ackRaw) => {
      const ack = safeAck(ackRaw);
      const d = data(socket);
      const room = rooms.get(d.roomCode ?? "");
      if (!room) return ack({ ok: false, error: "Not in a room. Rejoin." });
      if (d.role !== "player" || !d.playerId) return ack({ ok: false, error: "The big screen is display only. Use a phone." });
      const actor: Actor = room.isHost(d.playerId) ? { role: "host", playerId: d.playerId } : { role: "player", playerId: d.playerId };
      try {
        const r = room.handle(type, payload && typeof payload === "object" ? payload : {}, actor);
        if (!r.ok) socket.emit("room:error", { intent: type, error: r.error, revision: room.snapshot().revision });
        ack(r);
      } catch (err) {
        console.error(`[room ${room.code}] ${type} threw`, err);
        ack({ ok: false, error: "Server error. Resyncing." });
        socket.emit("room:snapshot", room.snapshot());
      }
    });
  }

  socket.on("room:resync", () => {
    const room = rooms.get(data(socket).roomCode ?? "");
    if (room) socket.emit("room:snapshot", room.snapshot());
  });

  socket.on("disconnect", () => {
    const d = data(socket);
    const room = rooms.get(d.roomCode ?? "");
    if (!room) return;
    if (d.role === "screen") {
      const anotherScreen = [...(io.sockets.adapter.rooms.get(room.code) ?? [])].some(
        (sid) => sid !== socket.id && (io.sockets.sockets.get(sid)?.data as SocketData)?.role === "screen"
      );
      if (!anotherScreen) room.setScreenStatus({ connected: false });
      return;
    }
    if (d.role !== "player" || !d.playerId) return;
    // Another live socket for the same player (fast refresh) keeps them connected.
    const stillHere = [...(io.sockets.adapter.rooms.get(room.code) ?? [])].some((sid) => {
      const s = io.sockets.sockets.get(sid);
      return s && s.id !== socket.id && (s.data as SocketData).playerId === d.playerId;
    });
    if (!stillHere) room.disconnect(d.playerId);
  });
});

// Drop rooms idle for 8 hours.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms)
    if (now - room.lastActivity > 8 * 3600_000) {
      room.destroy();
      rooms.delete(code);
    }
}, 600_000).unref();

http.listen(PORT, HOST, () => {
  const lan = lanAddresses();
  console.log(`\n  The Climb server ${BUILD_VERSION}`);
  console.log(`  Content: ${content.minigames.length} mini-games, ${content.forfeits.length} forfeits`);
  console.log(`  Local:   http://localhost:${PORT}/`);
  const port = PORT === 80 ? "" : `:${PORT}`;
  for (const a of lan) console.log(`  TV:      open  http://${a}${port}/tv  in the TV browser`);
  if (!existsSync(DIST)) console.log("  (dist/ not built: use `npm run dev` and open the Vite URL, or run `npm run build`)");
  console.log("");
});
