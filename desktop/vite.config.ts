import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Bundled local frontend for the Tauri shell (no remote content in the privileged webview).
export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  // Reuse pure, framework-free modules from the web app (validation, formatting, analytics, DB types).
  resolve: { alias: { "@": path.resolve(__dirname, "../src") } },
  envPrefix: ["VITE_"],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  // A local desktop bundle is loaded from disk, so a single ~0.5 MB chunk is acceptable.
  build: { outDir: "dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 800 },
});
