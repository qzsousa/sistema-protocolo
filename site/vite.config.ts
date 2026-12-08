import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// O site vai para docs/ (publicado pelo GitHub Pages). Os .md de docs/ são preservados:
// o script site:build apaga só o que o build gera.
export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [react()],
  build: {
    outDir: path.resolve(__dirname, "../docs"),
    emptyOutDir: false,
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, "index.html"),
        design: path.resolve(__dirname, "design.html"),
        manual: path.resolve(__dirname, "manual.html"),
        versoes: path.resolve(__dirname, "versoes.html"),
      },
    },
  },
});
