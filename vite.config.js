import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000",
      "/health": "http://localhost:3000",
      "/widget.js": "http://localhost:3000"
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  },
  test: {
    // Vitest — tests côté serveur uniquement (Node, pas de DOM)
    environment: "node",
    include: ["tests/**/*.test.js"],
    coverage: { reporter: ["text"] }
  }
});
