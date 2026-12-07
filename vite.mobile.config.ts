import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  root: "src/mobile",
  build: { outDir: "../../dist/mobile", emptyOutDir: true },
  server: { port: 5174 }
});
