import { test, expect } from "@playwright/test";
import { io, type Socket } from "socket.io-client";
import { randomBytes } from "node:crypto";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { spawn, type ChildProcess } from "node:child_process";
import type { AddressInfo } from "node:net";
import type { AckResponse, HostSnapshot, RoomSnapshot } from "../../shared/game-events";

function ack<T>(socket: Socket, event: string, payload: object): Promise<AckResponse<T>> {
  return socket.timeout(5000).emitWithAck(event, payload);
}
async function freePort() {
  const listener = createServer();
  listener.listen(0, "127.0.0.1");
  await once(listener, "listening");
  const { port } = listener.address() as AddressInfo;
  await new Promise<void>(resolve => listener.close(() => resolve()));
  return port;
}

test("one-time host pairing, role privacy and atomic room recovery after a server restart", async ({ request }) => {
  const directory = mkdtempSync(join(tmpdir(), "climb-room-"));
  const port = await freePort();
  const url = "http://127.0.0.1:" + port;
  let child: ChildProcess | null = null;
  const clients: Socket[] = [];
  async function start() {
    child = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
      cwd: resolve("."), env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", CLIMB_STATE_DIR: directory },
      stdio: "ignore",
    });
    await expect.poll(async () => { try { return (await request.get(url + "/api/health")).ok(); } catch { return false; } }).toBe(true);
  }
  async function stop() {
    clients.splice(0).forEach(socket => socket.disconnect());
    if (child?.exitCode === null) { const exit = once(child, "exit"); child.kill("SIGTERM"); await exit; }
    child = null;
  }
  async function connect() {
    const socket = io(url, { forceNew: true, transports: ["websocket"], reconnection: false });
    clients.push(socket);
    await new Promise<void>(resolve => socket.once("connect", resolve));
    return socket;
  }
  try {
    await start();
    const tv = await connect();
    const host = await connect();
    const unpaired = await connect();
    let screen: RoomSnapshot | undefined;
    let privateMessageOnTv = false;
    let controller: HostSnapshot | undefined;
    let credential: string | null = null;
    tv.on("room:snapshot", s => { screen = s; });
    tv.on("room:private", () => { privateMessageOnTv = true; });
    tv.on("room:pairing", data => { credential = data.credential; });
    host.on("room:private", s => { controller = s; });
    const created = await ack<{roomCode:string;token:string}>(tv, "screen:create", {});
    if (!created.ok || !created.data) throw Error("TV creation failed");
    const {roomCode, token:tvToken} = created.data;
    const hostToken = randomBytes(24).toString("hex");
    const claim = {roomCode, credential, token:hostToken};
    expect((await ack(unpaired, "host:pair", {...claim, credential:roomCode})).ok).toBe(false);
    expect((await ack(unpaired, "room:resume", {roomCode, role:"host", token:tvToken})).ok).toBe(false);
    expect((await ack(host, "host:pair", claim)).ok).toBe(true);
    expect((await ack(unpaired, "host:pair", claim)).ok).toBe(false);
    const envelope = {revision:controller!.revision, intentId:"first", command:{type:"team-upsert", name:"Waves"}};
    expect((await ack(tv, "host:command", envelope)).ok).toBe(false);
    expect((await ack(unpaired, "host:command", envelope)).ok).toBe(false);
    expect((await ack(host, "host:command", envelope)).ok).toBe(true);
    expect(await ack(host, "host:command", envelope)).toMatchObject({ok:true, duplicate:true});
    await expect.poll(() => screen?.teams.length).toBe(1);
    expect(credential).toBeNull();
    expect(screen).not.toHaveProperty("privateChallenge");
    expect(screen).not.toHaveProperty("disabledCardIds");
    expect(controller).toHaveProperty("privateChallenge");
    expect(privateMessageOnTv).toBe(false);
    expect((await request.get(url + "/api/content")).status()).toBe(404);
    expect((await request.get(url + "/.climb-state/" + roomCode + ".json")).status()).toBe(404);
    expect(statSync(join(directory,roomCode + ".json")).mode & 0o777).toBe(0o600);
    const old = screen!;
    await stop();
    await start();
    const restored = await connect();
    const received = new Promise<HostSnapshot>(resolve => restored.once("room:private", resolve));
    expect((await ack(restored, "room:resume", { roomCode, role:"host", token:hostToken })).ok).toBe(true);
    const saved = await received;
    expect(saved.teams).toEqual(old.teams);
    expect(saved.revision).toBe(old.revision);
    expect(await ack(restored,"host:command",envelope)).toMatchObject({ok:true,duplicate:true});
  } finally { await stop(); }
});
