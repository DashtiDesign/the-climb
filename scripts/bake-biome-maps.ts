// Offline build tool. Bake the public terrain once for devices without WebGL.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { BIOMES } from "../shared/board";

const root = resolve("client");
const server = await createServer({
  root, configFile: false, logLevel: "error",
  server: { host: "127.0.0.1", port: 0, fs: { allow: [resolve(".")] } },
  plugins: [{
    name: "capture-biome-map", configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (req.url !== "/bake.html") return next();
        res.setHeader("content-type", "text/html");
        res.end('<style>*{margin:0}#world{width:1600px;height:900px}</style><div id="world"></div><script type="module" src="/@fs/' +
          resolve("scripts/render-biome-map.ts") + '"></script>');
      });
    }
  }],
});
await server.listen();
const address = server.httpServer!.address();
if (!address || typeof address === "string") throw Error("No artwork server address");
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: {width:1600,height:900} });
  page.on("pageerror", e => console.error(e.message));
  await page.goto("http://127.0.0.1:" + address.port + "/bake.html");
  await page.waitForFunction(() => typeof window.bakeClimbMap === "function");
  const directory = resolve("public/assets/biomes");
  await mkdir(directory, { recursive: true });
  const cameras: Record<string, number[]> = {};
  for (const id of ["overview", ...BIOMES.map(b => b.id)] as const) {
    const { image, matrix } = await page.evaluate(id => window.bakeClimbMap(id), id);
    cameras[id] = matrix;
    await writeFile(join(directory, id.toLowerCase() + ".webp"), Buffer.from(image.split(",")[1], "base64"));
    console.log("Captured", id);
  }
  await writeFile(resolve("client/src/components/biome-cameras.json"), JSON.stringify(cameras, null, 2) + "\n");
} finally { await browser?.close(); await server.close(); }
