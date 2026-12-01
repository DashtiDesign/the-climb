import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";

// The big screen runs in a smart-TV browser (Tizen / webOS / Android TV), which often ships an
// older Chromium. The legacy plugin adds a transpiled + polyfilled bundle for those engines.
export default defineConfig({
  root: "client",
  publicDir: "../public",
  plugins: [
    react(),
    legacy({ targets: ["chrome >= 63", "safari >= 12", "samsung >= 9", "defaults"], modernPolyfills: true }),
  ],
  build: { outDir: "../dist", emptyOutDir: true, cssTarget: ["chrome63", "safari12"] },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/socket.io": { target: "http://localhost:3000", ws: true },
      "/api": "http://localhost:3000",
    },
  },
});
