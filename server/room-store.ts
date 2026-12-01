import { randomBytes, randomInt, createHash, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, unlinkSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import { Room } from "./room";

type Credentials = { tvHash: string; pair: string | null; hostHash: string | null };
export type SessionRoom = { room: Room; keys: Credentials; lastActive: number };

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const idleLimit = 8 * 3600_000;
export const secret = () => randomBytes(24).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export function matches(value: unknown, digest: string | null) {
  return typeof value === "string" && value.length > 0 && value.length < 256 && !!digest &&
    timingSafeEqual(Buffer.from(hash(value)), Buffer.from(digest));
}

export class RoomStore {
  private records = new Map<string, SessionRoom>();
  private directory = resolve(process.env.CLIMB_STATE_DIR || ".climb-state");

  constructor(private publish: (record: SessionRoom) => void) {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  get size() { return this.records.size; }
  private file(code: string) { return join(this.directory, code + ".json"); }
  save(record: SessionRoom) {
    record.lastActive = Date.now();
    const file = this.file(record.room.code);
    const data = { version: 2, keys: record.keys, saved: record.room.serialize(), lastActive: record.lastActive };
    writeFileSync(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  }

  private register(record: SessionRoom) {
    this.records.set(record.room.code, record);
    record.room.subscribe(() => {
      try { this.save(record); }
      catch (error) {
        // Keep the in-memory room playable if the laptop disk becomes unavailable.
        console.error("Room autosave failed", record.room.code, error instanceof Error ? error.message : "");
      }
      this.publish(record);
    });
    return record;
  }

  create() {
    let code: string;
    do { code = Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join(""); }
    while (this.records.has(code) || existsSync(this.file(code)));
    const token = secret();
    const record = { room: new Room(code), keys: { tvHash: hash(token), pair: secret(), hostHash: null }, lastActive: Date.now() };
    this.save(record);
    return { record: this.register(record), token };
  }

  get(key: unknown) {
    const code = typeof key === "string" ? key.toUpperCase() : "";
    if (!/^[A-Z2-9]{4}$/.test(code)) return;
    const live = this.records.get(code);
    if (live) return live;
    const path = this.file(code);
    if (!existsSync(path)) return;
    try {
      const entry = JSON.parse(readFileSync(path, "utf8"));
      if (entry.version !== 2 || entry.lastActive < Date.now() - idleLimit ||
        !/^[a-f0-9]{64}$/.test(entry.keys.tvHash) ||
        (entry.keys.hostHash !== null && !/^[a-f0-9]{64}$/.test(entry.keys.hostHash))) return;
      const room = new Room(code, { saved: entry.saved });
      return this.register({ room, keys: entry.keys, lastActive: entry.lastActive });
    } catch {
      console.error("Could not open saved room", code);
      return;
    }
  }

  expire(inUse: (code: string) => boolean) {
    const cutoff = Date.now() - idleLimit;
    for (const name of readdirSync(this.directory)) {
      if (!/^[A-Z2-9]{4}\.json$/.test(name)) continue;
      const code = name.slice(0, 4);
      const path = this.file(code);
      if (inUse(code) || statSync(path).mtimeMs >= cutoff) continue;
      this.records.get(code)?.room.dispose();
      this.records.delete(code);
      unlinkSync(path);
    }
  }
}
