import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { criarApp } from "../api/src/app";
import type { Store, NovaAssinatura } from "../api/src/store";
import { mascararCpf, mascararTelefone } from "../api/src/validacao";

const TOKEN = "token-de-teste-do-computador";
const SITE = "https://protocolo.exemplo.com";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const ID2 = "aaaaaaaa-0000-4000-8000-000000000002";
const ID_FALTANDO = "aaaaaaaa-0000-4000-8000-000000000099";
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("traço")]);

/** Store em memória que imita as regras do banco relevantes para a API. */
function memoria() {
  const atendimentos = new Map<string, any>();
  const assinaturas: NovaAssinatura[] = [];
  const arquivos = new Map<string, Buffer>();
  const sessoes = new Map<string, { atendimento_id: string; expira_em: string; usada: boolean; cancelada: boolean; por: string | null }>();
  const perfis = new Map<string, string>([["admin-1", "admin"], ["leitor-1", "leitura"], ["recep-1", "recepcao"]]);
  const sincronizadoPor: (string | null)[] = [];

  const valida = (tokenSha: string) => {
    const s = sessoes.get(tokenSha);
    const a = s && atendimentos.get(s.atendimento_id);
    if (!s || !a || s.cancelada || a.deleted_at || Date.parse(s.expira_em) < Date.now()) return { erro: "invalida" as const };
    if (s.usada || a.status === "concluido") return { erro: "ja_assinado" as const };
    return { s, a };
  };

  const store: Store = {
    async sincronizar(estacao, linhas, usuario) {
      sincronizadoPor.push(usuario);
      for (const l of linhas) atendimentos.set(l.id, { ...l, estacao_id: estacao });
      return linhas.map((l) => l.id);
    },
    async statusAtendimento(id) { const a = atendimentos.get(id); return a ? { status: a.status, deleted_at: a.deleted_at } : null; },
    async criarSessao(id, tokenSha, expira, por) {
      const a = atendimentos.get(id);
      if (!a || a.deleted_at) return "nao_encontrado";
      if (a.status === "concluido") return "ja_assinado";
      for (const s of sessoes.values()) if (s.atendimento_id === id) s.cancelada = true;
      sessoes.set(tokenSha, { atendimento_id: id, expira_em: expira, usada: false, cancelada: false, por });
      return "ok";
    },
    async lerSessao(tokenSha) {
      const v = valida(tokenSha);
      if ("erro" in v) return v;
      const { nome, cpf, telefone, setor, motivo } = v.a;
      return { atendimento_id: v.s.atendimento_id, expira_em: v.s.expira_em, nome, cpf, telefone, setor, motivo };
    },
    async concluirSessao(tokenSha, arq) {
      const v = valida(tokenSha);
      if ("erro" in v) return v;
      assinaturas.push({ atendimento_id: v.s.atendimento_id, origem: "celular", registrada_em: "", ...arq });
      v.a.status = "concluido";
      v.s.usada = true;
      return { ok: true, atendimento_id: v.s.atendimento_id };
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
  return { store, atendimentos, assinaturas, arquivos, sessoes, perfis, sincronizadoPor };
}

const mem = memoria();
let server: Server;
let base = "";

beforeAll(async () => {
  const app = criarApp(mem.store, {
    estacaoId: "pc-1", estacaoTokenSha256: sha(TOKEN), origens: [SITE, "http://localhost:5173"], limitePublicoPorMin: 1000
  });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

const auth = { authorization: `Bearer ${TOKEN}` };
const usuario = (u: string) => ({ authorization: `Bearer jwt-${u}`, origin: SITE });
const linha = (extra: object = {}) => ({
  id: ID, nome: "Maria", cpf: "529.982.247-25", telefone: "(11) 98888-7777", setor: "Protocolo",
  motivo: "Documentos", status: "pendente", created_at: "2026-12-07T10:00:00.000Z",
  updated_at: "2026-12-07T10:00:00.000Z", deleted_at: null, ...extra
});
const postJson = (path: string, body: unknown, headers: Record<string, string> = auth) =>
  fetch(base + path, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(body) });

describe("API: app .exe (token da estação, transição)", () => {
  it("health é público", async () => {
    expect((await fetch(base + "/health")).status).toBe(200);
  });

  it("recusa token errado ou ausente", async () => {
    expect((await fetch(base + "/v1/ping")).status).toBe(401);
    expect((await fetch(base + "/v1/ping", { headers: { authorization: "Bearer outro" } })).status).toBe(401);
    expect((await fetch(base + "/v1/ping", { headers: auth })).status).toBe(200);
  });

  it("sincroniza lote válido (sem usuário) e recusa registro inválido", async () => {
    const r = await postJson("/v1/sync/atendimentos", { atendimentos: [linha()] });
    expect(r.status).toBe(200);
    expect((await r.json()).aceitos).toEqual([ID]);
    expect(mem.atendimentos.get(ID).estacao_id).toBe("pc-1");
    expect(mem.sincronizadoPor.at(-1)).toBeNull();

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

describe("API: site (login)", () => {
  it("recepção e admin gravam; leitura, sem perfil e sem login não", async () => {
    const corpo = { atendimentos: [linha({ id: ID2 })] };
    expect((await postJson("/v1/sync/atendimentos", corpo, { origin: SITE })).status).toBe(401);
    expect((await postJson("/v1/sync/atendimentos", corpo, usuario("ninguem"))).status).toBe(403);
    expect((await postJson("/v1/sync/atendimentos", corpo, usuario("leitor-1"))).status).toBe(403);
    expect((await postJson("/v1/sync/atendimentos", corpo, usuario("admin-1"))).status).toBe(200);
    const r = await postJson("/v1/sync/atendimentos", corpo, usuario("recep-1"));
    expect(r.status).toBe(200);
    expect(mem.sincronizadoPor.at(-1)).toBe("recep-1");
  });

  it("CORS só libera as origens do site, inclusive no preflight de upload", async () => {
    const ok = await fetch(base + "/v1/atendimentos/x/assinaturas", { method: "OPTIONS", headers: { origin: SITE } });
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe(SITE);
    expect(ok.headers.get("access-control-allow-headers")).toContain("x-sha256");
    const dev = await fetch(base + "/v1/ping", { headers: { origin: "http://localhost:5173" } });
    expect(dev.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    const outro = await fetch(base + "/v1/ping", { method: "OPTIONS", headers: { origin: "https://malicioso.com" } });
    expect(outro.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("API: QR code e assinatura pelo celular", () => {
  const novaSessao = async (id = ID2, quem = "recep-1") => {
    const r = await fetch(`${base}/v1/atendimentos/${id}/sessao`, { method: "POST", headers: usuario(quem) });
    return { status: r.status, corpo: await r.json() as any };
  };
  const assinar = (token: string, corpo: Buffer = PNG, tipo = "image/png") =>
    fetch(`${base}/v1/assinar/${token}`, { method: "POST", headers: { "content-type": tipo }, body: corpo });

  it("só quem grava gera QR; atendimento precisa estar na nuvem", async () => {
    expect((await novaSessao(ID2, "leitor-1")).status).toBe(403);
    expect((await novaSessao(ID_FALTANDO)).status).toBe(409);
    expect((await fetch(`${base}/v1/atendimentos/abc/sessao`, { method: "POST", headers: usuario("recep-1") })).status).toBe(400);
  });

  it("celular lê os dados com CPF e telefone mascarados, sem login", async () => {
    const { status, corpo } = await novaSessao();
    expect(status).toBe(201);
    expect(corpo.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(corpo.expiraEm)).toBeGreaterThan(Date.now());
    // O banco guarda só o hash do token.
    expect(mem.sessoes.has(sha(corpo.token))).toBe(true);
    expect(mem.sessoes.get(sha(corpo.token))!.por).toBe("recep-1");

    const r = await fetch(`${base}/v1/assinar/${corpo.token}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const d = await r.json() as any;
    expect(d.atendimento).toEqual({ nome: "Maria", cpf: "***.982.247-**", telefone: "(11) *****-7777", setor: "Protocolo", motivo: "Documentos" });
  });

  it("gerar um QR novo invalida o anterior", async () => {
    const a = (await novaSessao()).corpo.token;
    const b = (await novaSessao()).corpo.token;
    expect((await fetch(`${base}/v1/assinar/${a}`)).status).toBe(404);
    expect((await fetch(`${base}/v1/assinar/${b}`)).status).toBe(200);
  });

  it("recusa token malformado, não-PNG e PNG grande demais", async () => {
    const { corpo } = await novaSessao();
    expect((await fetch(`${base}/v1/assinar/curto`)).status).toBe(404);
    expect((await assinar("x".repeat(43))).status).toBe(404);
    expect((await assinar(corpo.token, Buffer.from("nao e png"))).status).toBe(400);
    expect((await assinar(corpo.token, PNG, "image/jpeg")).status).toBe(400);
    expect((await assinar(corpo.token, Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]))).status).toBe(413);
  });

  it("assina, conclui, o site vê pelo status, e o token não vale de novo", async () => {
    const { corpo } = await novaSessao();
    const antes = await fetch(`${base}/v1/atendimentos/${ID2}/status`, { headers: usuario("recep-1") });
    expect(await antes.json()).toEqual({ status: "pendente", excluido: false });

    const n = mem.assinaturas.length;
    expect((await assinar(corpo.token)).status).toBe(201);
    expect(mem.arquivos.has(`${ID2}/${sha(PNG)}.png`)).toBe(true);
    expect(mem.assinaturas).toHaveLength(n + 1);
    expect(mem.assinaturas.at(-1)!.origem).toBe("celular");

    const depois = await fetch(`${base}/v1/atendimentos/${ID2}/status`, { headers: usuario("recep-1") });
    expect((await depois.json() as any).status).toBe("concluido");

    expect((await assinar(corpo.token)).status).toBe(409);
    expect((await fetch(`${base}/v1/assinar/${corpo.token}`)).status).toBe(409);
    expect((await novaSessao()).status).toBe(409);
  });

  it("status exige login de quem grava", async () => {
    expect((await fetch(`${base}/v1/atendimentos/${ID2}/status`)).status).toBe(401);
    expect((await fetch(`${base}/v1/atendimentos/${ID2}/status`, { headers: usuario("leitor-1") })).status).toBe(403);
    expect((await fetch(`${base}/v1/atendimentos/${ID_FALTANDO}/status`, { headers: usuario("recep-1") })).status).toBe(404);
  });
});

describe("API: limite de tentativas nas rotas do celular", () => {
  it("bloqueia após o limite por minuto", async () => {
    const app = criarApp(mem.store, { estacaoId: "pc-1", origens: [], limitePublicoPorMin: 3 });
    const s = app.listen(0);
    await new Promise((r) => s.once("listening", r));
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1/assinar/${"x".repeat(43)}`;
    try {
      const codigos = [];
      for (let i = 0; i < 4; i++) codigos.push((await fetch(url)).status);
      expect(codigos).toEqual([404, 404, 404, 429]);
    } finally { s.close(); }
  });

  it("sem token da estação configurado, nenhum bearer vira estação", async () => {
    const app = criarApp(mem.store, { estacaoId: "pc-1", origens: [] });
    const s = app.listen(0);
    await new Promise((r) => s.once("listening", r));
    try {
      const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/v1/ping`, { headers: auth });
      expect(r.status).toBe(401);
    } finally { s.close(); }
  });
});

describe("API: administração", () => {
  const h = (jwt: string) => ({ authorization: `Bearer ${jwt}`, origin: SITE });

  it("exige login de admin", async () => {
    expect((await fetch(base + "/v1/painel/usuarios")).status).toBe(401);
    expect((await fetch(base + "/v1/painel/usuarios", { headers: h("jwt-leitor-1") })).status).toBe(403);
    expect((await fetch(base + "/v1/painel/usuarios", { headers: h("jwt-recep-1") })).status).toBe(403);
    const r = await fetch(base + "/v1/painel/usuarios", { headers: h("jwt-admin-1") });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe(SITE);
  });

  it("token do computador não abre a administração", async () => {
    expect((await fetch(base + "/v1/painel/usuarios", { headers: auth })).status).toBe(401);
  });

  it("convida (inclusive recepção), valida e não deixa o admin remover a si mesmo", async () => {
    expect((await postJson("/v1/painel/usuarios", { email: "nao-e-email", papel: "leitura" }, h("jwt-admin-1"))).status).toBe(400);
    expect((await postJson("/v1/painel/usuarios", { email: "a@b.com", papel: "dono" }, h("jwt-admin-1"))).status).toBe(400);
    expect((await postJson("/v1/painel/usuarios", { email: "Novo@B.com", papel: "leitura" }, h("jwt-admin-1"))).status).toBe(201);
    expect(mem.perfis.get("novo@b.com")).toBe("leitura");
    expect((await postJson("/v1/painel/usuarios", { email: "rec@b.com", papel: "recepcao" }, h("jwt-admin-1"))).status).toBe(201);
    expect(mem.perfis.get("rec@b.com")).toBe("recepcao");
    const proprio = await fetch(base + "/v1/painel/usuarios/admin-1", { method: "DELETE", headers: h("jwt-admin-1") });
    expect(proprio.status).toBe(400); // "admin-1" não é uuid → já recusa
  });
});

describe("máscaras", () => {
  it("CPF e telefone", () => {
    expect(mascararCpf("529.982.247-25")).toBe("***.982.247-**");
    expect(mascararCpf("123")).toBe("***");
    expect(mascararTelefone("(11) 3333-4444")).toBe("(11) ****-4444");
    expect(mascararTelefone("12")).toBe("****");
  });
});
