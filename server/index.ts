import express from "express";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { existsSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { RoomStore, matches, hash, type SessionRoom } from "./room-store";
import { SOUNDBOARD } from "../shared/game-events";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const DIST = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const app = express();
const http = createServer(app);
const io = new Server(http, { pingInterval: 5000, pingTimeout: 8000, maxHttpBufferSize: 32_768 });
const channel = (role: string, code: string) => role + ":" + code;
const rooms = new RoomStore(({ room }) => {
  io.to(channel("tv", room.code)).emit("room:snapshot", room.publicSnapshot());
  io.to(channel("host", room.code)).emit("room:private", room.hostSnapshot());
});
const lanAddresses = () => Object.values(networkInterfaces()).flatMap(list =>
  (list ?? []).filter(a => a.family === "IPv4" && !a.internal).map(a => a.address));
app.get("/api/info", (_req, res) => res.json({ port: PORT, publicUrl: process.env.PUBLIC_URL || null, lanAddresses: lanAddresses() }));
app.get("/api/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.use("/api", (_req, res) => res.sendStatus(404));
if (existsSync(DIST)) {
  // Serve the build's precompressed .gz copies (scripts/precompress.ts) to browsers that accept gzip.
  app.use((req, res, next) => {
    if (!/\.(js|css|svg|json)$/.test(req.path) || !/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return next();
    let file: string;
    try { file = resolve(DIST, "." + decodeURIComponent(req.path)); } catch { return next(); }
    if (!file.startsWith(DIST + sep) || !existsSync(file + ".gz")) return next();
    res.vary("Accept-Encoding").type(extname(file)).set("Content-Encoding", "gzip");
    res.sendFile(file + ".gz", { maxAge: "1h" });
  });
  app.use(express.static(DIST, { index: false, maxAge: "1h" }));
  app.get(/^\/(?:tv|screen|host(?:\/[A-Za-z0-9]{4})?|world-check)?\/?$/, (_req, res) => res.sendFile(join(DIST, "index.html")));
}

function presence(record: SessionRoom) {
  const code = record.room.code;
  const info = { hostPaired: !!record.keys.hostHash, hostOnline: !!io.sockets.adapter.rooms.get(channel("host", code))?.size };
  io.to(channel("tv", code)).emit("room:pairing", { ...info, credential: record.keys.pair });
}

io.on("connection", socket => {
  let record: SessionRoom | undefined;
  let role: "tv" | "host" | undefined;
  function snapshot() {
    if (!record || !role) return;
    if (role === "host") socket.emit("room:private", record.room.hostSnapshot());
    else socket.emit("room:snapshot", record.room.publicSnapshot());
  }
  function attach(next: SessionRoom, nextRole: "tv" | "host") {
    if (record && role) {
      socket.leave(channel(role, record.room.code));
      presence(record);
    }
    record = next;
    role = nextRole;
    socket.join(channel(role, record.room.code));
    snapshot();
    presence(record);
  }
  // Bound all clients to the role authenticated on their socket. Room codes are identifiers.
  socket.on("screen:create", (_payload, ack) => {
    if (typeof ack !== "function" || record) return;
    try {
      const { record: next, token } = rooms.create();
      attach(next, "tv");
      ack({ ok: true, data: { roomCode: next.room.code, token } });
    } catch {
      ack({ ok: false, error: "Room creation failed. Check the server’s save directory and refresh." });
    }
  });
  socket.on("room:resume", (p, ack) => {
    if (typeof ack !== "function") return;
    const next = rooms.get(p?.roomCode);
    if (!next || !["host","tv"].includes(p?.role) || !matches(p?.token, p.role === "host" ? next.keys.hostHash : next.keys.tvHash))
      return ack({ ok: false, error: "This session has expired. Open the TV to pair." });
    attach(next, p.role);
    ack({ ok: true });
  });
  socket.on("host:pair", (p, ack) => {
    if (typeof ack !== "function") return;
    const next = rooms.get(p?.roomCode);
    if (!next?.keys.pair || !matches(p?.credential, hash(next.keys.pair)) || typeof p?.token !== "string" || !/^[a-f0-9]{48}$/.test(p.token))
      return ack({ ok: false, error: "Pairing link is invalid or has already been claimed." });
    const oldKeys = next.keys;
    next.keys = { ...oldKeys, hostHash: hash(p.token), pair: null };
    try { rooms.save(next); }
    catch {
      next.keys = oldKeys;
      return ack({ ok: false, error: "Could not save the host session. Check the server’s save directory and pair again." });
    }
    attach(next, "host");
    ack({ ok: true });
  });
  socket.on("host:command", (p, ack) => {
    if (typeof ack !== "function") return;
    if (role !== "host" || !record) return ack({ ok: false, error: "Host pairing required." });
    try {
      const result = record.room.hostCommand("host", p?.command, { intentId: p?.intentId, revision: p?.revision });
      if (!result.ok) snapshot();
      ack(result);
    } catch (error) {
      console.error("Room command failed", record.room.code, error instanceof Error ? error.name : "");
      snapshot();
      ack({ ok: false, error: "The command could not be saved. Check the current turn." });
    }
  });
  // Soundboard: a passing effect for the TV, not game state. Nothing is saved or undone.
  let lastSound = 0;
  socket.on("host:sound", (p, ack) => {
    if (typeof ack !== "function") return;
    if (role !== "host" || !record) return ack({ ok: false, error: "Host pairing required." });
    if (!SOUNDBOARD.includes(p?.name)) return ack({ ok: false, error: "Unknown sound." });
    const now = Date.now();
    if (now - lastSound < 400) return ack({ ok: true, duplicate: true });
    lastSound = now;
    io.to(channel("tv", record.room.code)).emit("room:sound", { name: p.name });
    ack({ ok: true });
  });
  socket.on("room:resync", snapshot);
  socket.on("disconnect", () => { if (record) presence(record); });
});
setInterval(() => rooms.expire(code => ["host","tv"].some(role => !!io.sockets.adapter.rooms.get(channel(role, code))?.size)), 600_000).unref();
http.listen(PORT, HOST, () => {
  console.log("The Climb is listening on port", PORT);
  for (const address of lanAddresses()) console.log("TV display", `http://${address}:${PORT}/tv`);
});
