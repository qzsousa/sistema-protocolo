import { defineConfig } from "vitest/config";
import { createRequire } from "node:module";

// O Vite desta versão não reconhece "node:sqlite" como módulo nativo do Node.
// Este plugin entrega o módulo real para os testes.
const require = createRequire(import.meta.url);

export default defineConfig({
  plugins: [{
    name: "node-sqlite",
    enforce: "pre",
    resolveId(id) { if (id === "node:sqlite" || id === "sqlite") return "\0node-sqlite"; },
    load(id) {
      if (id !== "\0node-sqlite") return;
      return `import { createRequire } from "node:module";
const m = createRequire(import.meta.url)("node:sqlite");
export const DatabaseSync = m.DatabaseSync;
export default m;`;
    }
  }],
  test: { include: ["tests/**/*.test.ts"] }
});
