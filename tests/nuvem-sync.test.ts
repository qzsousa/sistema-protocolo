/**
 * Sincronizador do app (SQLite real em memória) falando com a API real
 * (criarApp) sobre HTTP, com um Store em memória no lugar do Supabase.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { initDb, getDb, q, concluirAtendimento, excluirAtendimento } from "../src/main/db";
import { Sincronizador, type ConfigNuvem } from "../src/main/sync";
import { criarApp } from "../api/src/app";
import type { Store, NovaAssinatura } from "../api/src/store";

const TOKEN = "token-de-teste-com-mais-de-vinte-caracteres";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

const nuvem = {
  atendimentos: new Map<string, any>(),
  assinaturas: [] as NovaAssinatura[],
  arquivos: new Map<string, Buffer>(),
  fora: false // simula a API fora do ar
};

const store: Store = {
  async sincronizar(estacao, linhas) {
    for (const l of linhas) {
      const atual = nuvem.atendimentos.get(l.id);
      if (!atual || l.updated_at > atual.updated_at) nuvem.atendimentos.set(l.id, { ...l, estacao_id: estacao });
    }
    return linhas.map((l) => l.id);
  },
  async atendimentoDaEstacao(id, e) { return nuvem.atendimentos.get(id)?.estacao_id === e; },
  async assinaturaExiste(id, s) { return nuvem.assinaturas.some((a) => a.atendimento_id === id && a.sha256 === s); },
  async enviarArquivo(c, b) { nuvem.arquivos.set(c, b); },
  async registrarAssinatura(a) { nuvem.assinaturas.push(a); },
  async usuarioDoJwt() { return null; },
  async papel() { return null; },
  async convidar() { return ""; },
  async listarUsuarios() { return []; },
  async removerAcesso() {}
};

let server: Server;
let cfg: ConfigNuvem;
let pasta: string;
let online = true;

// fetch que "cai" quando a nuvem está fora (como uma falha de rede real).
const fetchSimulado: typeof fetch = async (input, init) => {
  if (nuvem.fora) throw new TypeError("fetch failed");
  return fetch(input, init);
};

const novoSinc = () => new Sincronizador({ obterConfig: () => cfg, online: () => online, fetch: fetchSimulado });

function criar(nome = "Maria Silva") {
  const id = randomUUID();
  const agora = new Date().toISOString();
  q().inserir.run(id, nome, "529.982.247-25", "(11) 98888-7777", "Protocolo", "Documentos", agora, agora);
  return id;
}

function arquivo(nome: string, conteudo: string) {
  const p = path.join(pasta, nome);
  fs.writeFileSync(p, conteudo);
  return p;
}

beforeAll(async () => {
  const app = criarApp(store, { estacaoId: "pc-1", estacaoTokenSha256: sha(TOKEN) });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  cfg = { apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: TOKEN };
  pasta = fs.mkdtempSync(path.join(os.tmpdir(), "protocolo-sync-"));
});
afterAll(() => { server.close(); fs.rmSync(pasta, { recursive: true, force: true }); });

beforeEach(() => {
  initDb(":memory:");
  nuvem.atendimentos.clear(); nuvem.assinaturas.length = 0; nuvem.arquivos.clear();
  nuvem.fora = false; online = true;
});

describe("sincronização", () => {
  it("sem configuração fica desligado e não envia nada", async () => {
    criar();
    const e = await new Sincronizador({ obterConfig: () => null }).rodar();
    expect(e.estado).toBe("desligado");
    expect(e.pendentes).toBe(1);
  });

  it("offline: registra localmente e sobe tudo quando a internet volta", async () => {
    const s = novoSinc();
    online = false;
    const a = criar("Ana");
    const b = criar("Bruno");
    concluirAtendimento(a, arquivo("a.png", "assinatura-ana"), "celular");
    concluirAtendimento(b, arquivo("b.pdf", "%PDF-bruno"), "anexo");

    const e1 = await s.rodar();
    expect(e1.estado).toBe("offline");
    expect(e1.pendentes).toBe(4); // 2 registros + 2 arquivos
    expect(nuvem.atendimentos.size).toBe(0);

    online = true;
    const e2 = await s.rodar();
    expect(e2.estado).toBe("ok");
    expect(e2.pendentes).toBe(0);
    expect(nuvem.atendimentos.get(a).status).toBe("concluido");
    expect(nuvem.assinaturas.map((x) => [x.origem, x.mime]).sort()).toEqual([["anexo", "application/pdf"], ["celular", "image/png"]]);
    expect(nuvem.arquivos.get(`${b}/${sha("%PDF-bruno")}.pdf`)?.toString()).toBe("%PDF-bruno");
  });

  it("API fora do ar: fica offline, mantém a fila e recupera depois", async () => {
    const s = novoSinc();
    criar();
    nuvem.fora = true;
    const e1 = await s.rodar();
    expect(e1.estado).toBe("offline");
    expect(e1.pendentes).toBe(1);
    nuvem.fora = false;
    expect((await s.rodar()).pendentes).toBe(0);
  });

  it("token errado vira estado de erro sem perder nada", async () => {
    criar();
    const e = await new Sincronizador({ obterConfig: () => ({ ...cfg, token: "x".repeat(30) }) }).rodar();
    expect(e.estado).toBe("erro");
    expect(e.mensagem).toMatch(/token/);
    expect(e.pendentes).toBe(1);
  });

  it("reenvio é idempotente e alteração posterior sobe de novo", async () => {
    const s = novoSinc();
    const id = criar();
    await s.rodar();
    await s.rodar();
    expect(nuvem.atendimentos.size).toBe(1);
    concluirAtendimento(id, arquivo("c.png", "assinatura-c"), "celular");
    expect(s.estado().pendentes).toBe(2);
    await s.rodar();
    expect(nuvem.atendimentos.get(id).status).toBe("concluido");
    expect(nuvem.assinaturas).toHaveLength(1);
  });

  it("novo anexo não apaga o anterior antes de subir; depois de subir, o antigo sai do disco", async () => {
    const s = novoSinc();
    const id = criar();
    const p1 = arquivo("d1.png", "primeira");
    const p2 = arquivo("d2.png", "segunda");
    concluirAtendimento(id, p1, "celular");
    concluirAtendimento(id, p2, "anexo");
    await s.rodar();
    expect(nuvem.assinaturas.map((x) => x.sha256).sort()).toEqual([sha("primeira"), sha("segunda")].sort());
    expect(fs.existsSync(p1)).toBe(false); // substituído e já guardado na nuvem
    expect(fs.existsSync(p2)).toBe(true);  // é a assinatura atual
  });

  it("exclusão com nuvem: some da tela, sobe como excluído e só então sai do computador", async () => {
    const s = novoSinc();
    online = false;
    const id = criar();
    const p = arquivo("e.png", "assinatura-e");
    concluirAtendimento(id, p, "celular");
    expect(excluirAtendimento(id, true)).toEqual([]);
    expect(q().porId.get(id)).toBeUndefined();
    expect((q().listar.all() as unknown[]).length).toBe(0);
    await s.rodar();
    expect(fs.existsSync(p)).toBe(true); // ainda não subiu: continua guardado

    online = true;
    await s.rodar();
    expect(nuvem.atendimentos.get(id).deleted_at).not.toBeNull();
    expect(nuvem.assinaturas).toHaveLength(1);
    expect(fs.existsSync(p)).toBe(false);
    expect(getDb().prepare("SELECT count(*) AS n FROM atendimentos").get()).toEqual({ n: 0 });
  });

  it("exclusão sem nuvem apaga na hora (comportamento antigo)", () => {
    const id = criar();
    const p = arquivo("f.png", "x");
    concluirAtendimento(id, p, "celular");
    expect(excluirAtendimento(id, false)).toEqual([p]);
    expect(getDb().prepare("SELECT count(*) AS n FROM atendimentos").get()).toEqual({ n: 0 });
  });

  it("arquivo sumido do disco é marcado com erro e não trava a fila", async () => {
    const s = novoSinc();
    const a = criar();
    const b = criar();
    concluirAtendimento(a, path.join(pasta, "nao-existe.png"), "celular");
    concluirAtendimento(b, arquivo("g.png", "ok"), "celular");
    const e = await s.rodar();
    expect(e.estado).toBe("ok");
    expect(e.comErro).toBe(1);
    expect(nuvem.assinaturas).toHaveLength(1);
  });

  it("registro inválido é isolado e o resto do lote sobe", async () => {
    const s = novoSinc();
    criar("Válido");
    const ruim = criar("x".repeat(500)); // nome maior que o permitido pela API
    const e = await s.rodar();
    expect(nuvem.atendimentos.size).toBe(1);
    expect(nuvem.atendimentos.has(ruim)).toBe(false);
    expect(e.comErro).toBe(1);
  });
});

describe("migração do banco antigo", () => {
  it("registros e assinaturas existentes entram na fila de envio", () => {
    const arq = path.join(pasta, `antigo-${Date.now()}.db`);
    const velho = new DatabaseSync(arq);
    velho.exec(`
      CREATE TABLE atendimentos (id TEXT PRIMARY KEY, nome TEXT NOT NULL, cpf TEXT NOT NULL, telefone TEXT NOT NULL,
        setor TEXT, motivo TEXT, assinatura_path TEXT, status TEXT NOT NULL DEFAULT 'pendente', created_at TEXT NOT NULL);
      INSERT INTO atendimentos VALUES ('11111111-1111-4111-8111-111111111111','A','1','1','S','M','C:/x/1.png','concluido','2026-01-01T00:00:00.000Z');
      INSERT INTO atendimentos VALUES ('22222222-2222-4222-8222-222222222222','B','1','1','S','M',NULL,'pendente','2026-01-02T00:00:00.000Z');
    `);
    velho.close();
    const dir = path.join(pasta, `ud-${Date.now()}`);
    fs.mkdirSync(path.join(dir, "data"), { recursive: true });
    fs.copyFileSync(arq, path.join(dir, "data", "protocolo.db"));

    initDb(dir);
    const d = getDb();
    expect(d.prepare("SELECT count(*) AS n FROM atendimentos WHERE sync_status = 'pendente' AND updated_at = created_at").get()).toEqual({ n: 2 });
    expect(d.prepare("SELECT origem, path FROM assinaturas_locais").all()).toEqual([{ origem: "desconhecida", path: "C:/x/1.png" }]);
    initDb(dir); // rodar de novo não duplica
    expect(getDb().prepare("SELECT count(*) AS n FROM assinaturas_locais").get()).toEqual({ n: 1 });
    getDb().close();
  });
});
