// Standalone client build: the same client/ sources Muse bundles, built
// with Vite + Tailwind v4. "@hatch/space-sdk" resolves to ./sdk (a local
// file: dependency), so no game file changes.
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);

/* The 33 real photos (client/src/assets/*.jpg) are not in the repo, so
   imports of them would fail the build. A missing photo resolves to "" so the
   experience cards simply render without their photo backdrop (the game
   already handles that). Drop the originals into client/src/assets/ and
   they are picked up automatically. */
const missingPhotos = (): Plugin => ({
  name: "missing-photos",
  enforce: "pre",
  resolveId(id, importer) {
    if (!importer || !/\.(jpe?g|png|webp)$/i.test(id)) return null;
    const file = resolve(dirname(importer), id);
    return existsSync(file) ? null : `\0missing-photo:${id}`;
  },
  load(id) {
    return id.startsWith("\0missing-photo:") ? "export default '';" : null;
  },
});

/** Large optional media/world data is mounted beside the web bundle and fetched only when needed. */
const externalWorldAssets = (): Plugin => ({
  name: "external-world-assets",
  apply: "build",
  closeBundle() {
    for (const path of ["music", "models", "terrain", "world2/cities"]) {
      const bundled = resolve(HERE, `dist/${path}`);
      if (existsSync(bundled)) rmSync(bundled, { recursive: true, force: true });
    }
  },
});

export default defineConfig({
  root: resolve(HERE, "../client"),
  base: "./",
  plugins: [missingPhotos(), externalWorldAssets(), react(), tailwindcss()],
  build: {
    outDir: resolve(HERE, "dist"), emptyOutDir: true, chunkSizeWarningLimit: 4000,
    // libraries in their own files: a game update re-downloads only the game code,
    // three.js / React stay in the browser cache (the server marks hashed files immutable)
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three/")) return "three";
          if (/node_modules\/(react|react-dom|scheduler|@tanstack)\//.test(id)) return "react";
          if (id.includes("/client/src/i18n-en") || id.includes("/client/src/stories-en") || id.includes("/client/src/places-en")) return "english";
          return undefined;
        },
      },
    },
  },
  server: {
    // 0.0.0.0 so a phone on the same Wi-Fi can open the Network URL Vite prints.
    // /actions still proxies to the API on this machine, so the phone only needs port 5173.
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { "/actions": `http://127.0.0.1:${PORT}` },
  },
});
