// Writes a .gz copy of each text asset in dist/ so the server can send compressed bytes
// without compressing on every request. Browsers only offer Brotli over HTTPS, and the
// game runs over plain HTTP on the local network, so gzip is the format they accept.
import { gzipSync, constants } from "node:zlib";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = join(import.meta.dirname, "../dist");
const compressible = /\.(js|css|svg|json|html|txt)$/;
let before = 0, after = 0, files = 0;

function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { walk(path); continue; }
    if (!compressible.test(name)) continue;
    const raw = readFileSync(path);
    if (raw.length < 1024) continue;
    const gz = gzipSync(raw, { level: constants.Z_BEST_COMPRESSION });
    if (gz.length >= raw.length * 0.9) continue;
    writeFileSync(path + ".gz", gz);
    before += raw.length; after += gz.length; files++;
  }
}

walk(dist);
console.log(`Precompressed ${files} files: ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB gzip.`);
