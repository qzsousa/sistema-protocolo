import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { criarApp } from "../api/src/app";
import type { Store, NovaAssinatura } from "../api/src/store";

const TOKEN = "token-de-teste-do-computador";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const ID_FALTANDO = "aaaaaaaa-0000-4000-8000-000000000099";

/** Store em memória que imita as regras do banco relevantes para a API. */
function memoria() {
  const atendimentos = new Map<string, any>();
  const assinaturas: NovaAssinatura[] = [];
  const arquivos = new Map<string, Buffer>();
  const perfis = new Map<string, string>([["admin-1", "admin"], ["leitor-1", "leitura"]]);
  const store: Store = {
    async sincronizar(estacao, linhas) {
      for (const l of linhas) atendimentos.set(l.id, { ...l, estacao_id: estacao });
      return linhas.map((l) => l.id);
    },
    async atendimentoDaEstacao(id, estacao) { return atendimentos.get(id)?.estacao_id === estacao; },
    async assinaturaExiste(id, s) { return assinaturas.some((a) => a.atendimento_id === id && a.sha256 === s); },
    async enviarArquivo(c, b) { arquivos.set(c, b); },
    async registrarAssinatura(a) { assinaturas.push(a); },
    async usuarioDoJwt(jwt) { return jwt.startsWith("jwt-") ? jwt.slice(4) : null; },
    async papel(u) { return perfis.get(u) ?? null; },
    async convidar(email, _n, papel) { perfis.set(email, papel); return "novo-id"; },
    async listarUsuarios() { return [...perfis].map(([id, papel]) => ({ id, email: null, nome: null, papel, criado_em: "" })); },
    async removerAcesso(id) { perfis.delete(id); }
  };
  return { store, atendimentos, assinaturas, arquivos, perfis };
}

const mem = memoria();
let server: Server;
let base = "";

beforeAll(async () => {
  const app = criarApp(mem.store, { estacaoId: "pc-1", estacaoTokenSha256: sha(TOKEN), painelUrl: "https://painel.exemplo.com" });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const auth = { authorization: `Bearer ${TOKEN}` };
const linha = (extra: object = {}) => ({
  id: ID, nome: "Maria", cpf: "529.982.247-25", telefone: "(11) 98888-7777", setor: "Protocolo",
  motivo: "Documentos", status: "pendente", created_at: "2026-12-07T10:00:00.000Z",
  updated_at: "2026-12-07T10:00:00.000Z", deleted_at: null, ...extra
});
const postJson = (path: string, body: unknown, headers: Record<string, string> = auth) =>
  fetch(base + path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("API — app do computador", () => {
  it("health é público", async () => {
    expect((await fetch(base + "/health")).status).toBe(200);
  });

  it("recusa token errado ou ausente", async () => {
    expect((await fetch(base + "/v1/ping")).status).toBe(401);
    expect((await fetch(base + "/v1/ping", { headers: { authorization: "Bearer outro" } })).status).toBe(401);
    expect((await fetch(base + "/v1/ping", { headers: auth })).status).toBe(200);
  });

  it("sincroniza lote válido e recusa registro inválido", async () => {
    const r = await postJson("/v1/sync/atendimentos", { atendimentos: [linha()] });
    expect(r.status).toBe(200);
    expect((await r.json()).aceitos).toEqual([ID]);
    expect(mem.atendimentos.get(ID).estacao_id).toBe("pc-1");

    expect((await postJson("/v1/sync/atendimentos", { atendimentos: [linha({ status: "outro" })] })).status).toBe(400);
    expect((await postJson("/v1/sync/atendimentos", { atendimentos: [] })).status).toBe(400);
    expect((await postJson("/v1/sync/atendimentos", { atendimentos: [linha({ id: "x" })] })).status).toBe(400);
  });

  const enviar = (id: string, corpo: Buffer, extra: Record<string, string> = {}) =>
    fetch(`${base}/v1/atendimentos/${id}/assinaturas`, {
      method: "POST",
      headers: { ...auth, "content-type": "image/png", "x-sha256": sha(corpo), "x-origem": "celular",
        "x-registrada-em": "2026-12-07T10:01:00.000Z", ...extra },
      body: corpo
    });

  it("recebe assinatura, guarda pelo hash e é idempotente", async () => {
    const png = Buffer.from("conteudo-png-falso");
    const r = await enviar(ID, png);
    expect(r.status).toBe(201);
    expect(mem.arquivos.has(`${ID}/${sha(png)}.png`)).toBe(true);
    expect(mem.assinaturas).toHaveLength(1);

    const r2 = await enviar(ID, png);
    expect(r2.status).toBe(200);
    expect((await r2.json()).jaExistia).toBe(true);
    expect(mem.assinaturas).toHaveLength(1);
  });

  it("novo anexo não substitui o anterior", async () => {
    expect((await enviar(ID, Buffer.from("outro-arquivo"))).status).toBe(201);
    expect(mem.assinaturas).toHaveLength(2);
  });

  it("recusa hash divergente, formato errado e atendimento não sincronizado", async () => {
    expect((await enviar(ID, Buffer.from("abc"), { "x-sha256": "0".repeat(64) })).status).toBe(422);
    expect((await enviar(ID, Buffer.from("abc"), { "content-type": "text/plain" })).status).toBe(415);
    expect((await enviar(ID_FALTANDO, Buffer.from("abc"))).status).toBe(409);
    expect((await enviar(ID, Buffer.from("abc"), { "x-origem": "hacker" })).status).toBe(400);
  });
});

describe("API — painel (admin)", () => {
  const h = (jwt: string) => ({ authorization: `Bearer ${jwt}`, origin: "https://painel.exemplo.com" });

  it("exige login de admin", async () => {
    expect((await fetch(base + "/v1/painel/usuarios")).status).toBe(401);
    expect((await fetch(base + "/v1/painel/usuarios", { headers: h("jwt-leitor-1") })).status).toBe(403);
    const r = await fetch(base + "/v1/painel/usuarios", { headers: h("jwt-admin-1") });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("https://painel.exemplo.com");
  });

  it("token do computador não abre o painel", async () => {
    expect((await fetch(base + "/v1/painel/usuarios", { headers: auth })).status).toBe(401);
  });

  it("preflight CORS só para a origem do painel", async () => {
    const ok = await fetch(base + "/v1/painel/usuarios", { method: "OPTIONS", headers: { origin: "https://painel.exemplo.com" } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://painel.exemplo.com");
    const outro = await fetch(base + "/v1/painel/usuarios", { method: "OPTIONS", headers: { origin: "https://malicioso.com" } });
    expect(outro.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("convida, valida e não deixa o admin remover a si mesmo", async () => {
    expect((await postJson("/v1/painel/usuarios", { email: "nao-e-email", papel: "leitura" }, h("jwt-admin-1"))).status).toBe(400);
    expect((await postJson("/v1/painel/usuarios", { email: "a@b.com", papel: "dono" }, h("jwt-admin-1"))).status).toBe(400);
    expect((await postJson("/v1/painel/usuarios", { email: "Novo@B.com", papel: "leitura" }, h("jwt-admin-1"))).status).toBe(201);
    expect(mem.perfis.get("novo@b.com")).toBe("leitura");
    const proprio = await fetch(base + "/v1/painel/usuarios/admin-1", { method: "DELETE", headers: h("jwt-admin-1") });
    expect(proprio.status).toBe(400); // "admin-1" não é uuid → já recusa
  });
});
