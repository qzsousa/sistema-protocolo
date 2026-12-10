import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Páginas: "/" (landing), "/manual/", "/app/" (sistema) e "/assinar/" (celular).
// Em desenvolvimento, /v1 e /demo vão para a API local (npm run dev:memoria na pasta api),
// assim o celular na mesma rede usa um endereço só.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { "/v1": "http://localhost:10000", "/demo": "http://localhost:10000" }
  },
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        manual: resolve(__dirname, "manual/index.html"),
        app: resolve(__dirname, "app/index.html"),
        assinar: resolve(__dirname, "assinar/index.html")
      }
    }
  }
});
