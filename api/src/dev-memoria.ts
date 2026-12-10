/**
 * API em modo demonstração: banco em memória, sem Supabase. Só para desenvolvimento local.
 *   npm run dev:memoria
 * Login falso: "Bearer demo-recepcao", "Bearer demo-leitura" ou "Bearer demo-admin".
 * Tudo some ao fechar.
 */
import { createHash, randomUUID } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import express from "express";
import { criarApp } from "./app";
import type { Store, NovaAssinatura, ErroSessao } from "./store";

const ESTACAO = "ure-leste3-recepcao";
const atendimentos = new Map<string, any>();
const assinaturas: NovaAssinatura[] = [];
const arquivos = new Map<string, { corpo: Buffer; mime: string }>();
const sessoes = new Map<string, { atendimento_id: string; expira_em: string; usada: boolean; cancelada: boolean }>();

/** Mesmos ids que o site usa no modo demonstração (web/src/app/dados.ts). */
const DEMO_IDS: Record<string, string> = {
  "demo-recepcao": "d0000000-0000-4000-8000-000000000001",
  "demo-leitura": "d0000000-0000-4000-8000-000000000002",
  "demo-admin": "d0000000-0000-4000-8000-000000000003"
};
const perfis = new Map<string, { email: string; nome: string; papel: string }>([
  [DEMO_IDS["demo-recepcao"], { email: "recepcao@demo", nome: "Recepção Demo", papel: "recepcao" }],
  [DEMO_IDS["demo-leitura"], { email: "leitura@demo", nome: "Consulta Demo", papel: "leitura" }],
  [DEMO_IDS["demo-admin"], { email: "admin@demo", nome: "Admin Demo", papel: "admin" }]
]);

const agora = () => new Date().toISOString();
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

// ---------------- Dados de exemplo ----------------

/** CPF válido a partir de 9 dígitos. */
function cpf(base: string) {
  const d = base.split("").map(Number);
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i);
    const r = (s * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  const t = d.join("");
  return `${t.slice(0, 3)}.${t.slice(3, 6)}.${t.slice(6, 9)}-${t.slice(9)}`;
}

/** PNG de uma "assinatura" desenhada (traço escuro em fundo branco). */
function pngAssinatura(semente: number): Buffer {
  const w = 520, h = 150;
  const px = Buffer.alloc(w * h * 4, 255);
  const ponto = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r) continue;
      const X = Math.round(x + dx), Y = Math.round(y + dy);
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const i = (Y * w + X) * 4;
      px[i] = 17; px[i + 1] = 24; px[i + 2] = 39; px[i + 3] = 255;
    }
  };
  for (let t = 0; t <= 1; t += 0.0006) {
    const x = 30 + t * 460;
    const y = 78 + Math.sin(t * 19 + semente) * 30 * Math.cos(t * 5 + semente / 2) + Math.sin(t * 61) * 6;
    ponto(x, y, 2);
  }
  for (let t = 0; t <= 1; t += 0.002) ponto(300 + t * 170, 118 - t * 14, 1.5); // sublinhado
  const linhas = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(linhas, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const bloco = (tipo: string, dados: Buffer) => {
    const t = Buffer.from(tipo, "latin1");
    const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])) >>> 0);
    return Buffer.concat([tam, t, dados, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr), bloco("IDAT", deflateSync(linhas)), bloco("IEND", Buffer.alloc(0))
  ]);
}

const PESSOAS = [
  ["Maria Aparecida Silva", "123456789", "(11) 98888-7777"],
  ["João Pereira Santos", "987654321", "(11) 97777-1234"],
  ["Ana Beatriz Costa", "456789123", "(11) 3333-4444"],
  ["Carlos Eduardo Lima", "321654987", "(11) 96666-5555"],
  ["Fernanda Oliveira Rocha", "741852963", "(11) 95555-2468"],
  ["Rafael Souza Martins", "159753486", "(11) 94444-1357"],
  ["Patrícia Gomes Ferreira", "852963741", "(11) 93333-8642"],
  ["Lucas Almeida Ribeiro", "369258147", "(11) 92222-9753"]
] as const;
const VISITAS: [number, string, string, number, boolean][] = [
  // pessoa, setor, motivo, dias atrás, assinado
  [0, "SEGRE", "Entrega de documentos", 0, false],
  [1, "SEPES", "Protocolo de requerimento", 0, true],
  [2, "SUPERVISÃO", "Reunião agendada", 0, false],
  [3, "SEFIN", "Solicitação de informações", 1, true],
  [0, "SEGRE", "Retirada de documentos", 1, true],
  [4, "SEVESC", "Matrícula: transferência de escola", 2, true],
  [5, "SEPES", "Entrega de atestado", 3, true],
  [6, "SEFISC", "Protocolo de requerimento", 4, true],
  [7, "SETEC", "Reunião agendada", 5, false],
  [1, "SEPES", "Retirada de documentos", 6, true],
  [2, "ASURE", "Solicitação de informações", 7, true],
  [3, "SEINTEC", "Entrega de documentos", 8, true],
  [4, "SEGRE", "Retirada de diploma", 9, true],
  [5, "SEAFIN", "Protocolo de requerimento", 12, true]
];
VISITAS.forEach(([p, setor, motivo, dias, assinado], i) => {
  const [nome, base, telefone] = PESSOAS[p];
  const quando = new Date();
  quando.setDate(quando.getDate() - dias);
  quando.setHours(8 + (i * 7) % 9, (i * 13) % 60, 0, 0);
  if (quando > new Date()) quando.setTime(Date.now() - (i + 1) * 9 * 60_000);
  const id = randomUUID();
  const t = quando.toISOString();
  atendimentos.set(id, {
    id, estacao_id: ESTACAO, nome, cpf: cpf(base), telefone, setor, motivo,
    status: assinado ? "concluido" : "pendente", created_at: t, updated_at: t, deleted_at: null,
    recebido_em: agora()
  });
  if (assinado) {
    const png = pngAssinatura(i);
    const sha = sha256(png);
    const caminho = `${id}/${sha}.png`;
    arquivos.set(caminho, { corpo: png, mime: "image/png" });
    assinaturas.push({ atendimento_id: id, storage_path: caminho, mime: "image/png", origem: "celular", sha256: sha, tamanho: png.length, registrada_em: t });
  }
});

// ---------------- Store em memória (mesmas regras do banco) ----------------

function valida(tokenSha: string): ErroSessao | { s: any; a: any } {
  const s = sessoes.get(tokenSha);
  const a = s && atendimentos.get(s.atendimento_id);
  if (!s || !a || s.cancelada || a.deleted_at || Date.parse(s.expira_em) < Date.now()) return { erro: "invalida" };
  if (s.usada || a.status === "concluido") return { erro: "ja_assinado" };
  return { s, a };
}

const store: Store = {
  async sincronizar(estacao, linhas) {
    const aceitos: string[] = [];
    for (const l of linhas) {
      const atual = atendimentos.get(l.id);
      if (atual && atual.estacao_id !== estacao) continue;
      if (!atual || l.updated_at > atual.updated_at) {
        atendimentos.set(l.id, {
          ...l, estacao_id: estacao,
          status: atual?.status === "concluido" ? "concluido" : l.status,
          deleted_at: atual?.deleted_at ?? l.deleted_at,
          recebido_em: agora() // hora do servidor: é o cursor da busca incremental do site
        });
      }
      aceitos.push(l.id);
    }
    return aceitos;
  },
  async statusAtendimento(id) { const a = atendimentos.get(id); return a ? { status: a.status, deleted_at: a.deleted_at } : null; },
  async criarSessao(id, tokenSha, expira) {
    const a = atendimentos.get(id);
    if (!a || a.deleted_at) return "nao_encontrado";
    if (a.status === "concluido") return "ja_assinado";
    for (const s of sessoes.values()) if (s.atendimento_id === id && !s.usada) s.cancelada = true;
    sessoes.set(tokenSha, { atendimento_id: id, expira_em: expira, usada: false, cancelada: false });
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
    assinaturas.push({ atendimento_id: v.s.atendimento_id, origem: "celular", registrada_em: agora(), ...arq });
    v.a.status = "concluido";
    v.a.updated_at = agora();
    v.a.recebido_em = agora();
    v.s.usada = true;
    console.log(`✓ Assinatura recebida pelo celular: ${v.a.nome}`);
    return { ok: true, atendimento_id: v.s.atendimento_id };
  },
  async atendimentoDaEstacao(id, estacao) { return atendimentos.get(id)?.estacao_id === estacao; },
  async assinaturaExiste(id, sha) { return assinaturas.some((a) => a.atendimento_id === id && a.sha256 === sha); },
  async enviarArquivo(caminho, corpo, mime) { arquivos.set(caminho, { corpo, mime }); },
  async registrarAssinatura(a) { assinaturas.push(a); },
  async usuarioDoJwt(jwt) { return DEMO_IDS[jwt] ?? null; },
  async papel(u) { return perfis.get(u)?.papel ?? null; },
  async convidar(email, nome, papel) {
    const id = randomUUID();
    perfis.set(id, { email, nome: nome ?? "", papel });
    console.log(`(demo) convite para ${email} como ${papel}: nenhum e-mail é enviado`);
    return id;
  },
  async listarUsuarios() {
    return [...perfis].map(([id, p]) => ({ id, email: p.email, nome: p.nome || null, papel: p.papel, criado_em: agora() }));
  },
  async removerAcesso(id) { perfis.delete(id); }
};

const api = criarApp(store, {
  estacaoId: ESTACAO,
  origens: ["http://localhost:5173", "http://127.0.0.1:5173"]
});

// Rotas só da demonstração, montadas antes da API (que responde 404 ao resto).
const app = express();
// ?desde=ISO devolve só o que a "nuvem" recebeu depois (inclui excluídos), como a consulta do site.
app.get("/demo/atendimentos", (req, res) => {
  const desde = typeof req.query.desde === "string" ? req.query.desde : null;
  const todos = [...atendimentos.values()];
  res.json(desde ? todos.filter((a) => a.recebido_em > desde) : todos.filter((a) => !a.deleted_at));
});
app.get("/demo/assinaturas/:id", (req, res) => {
  const a = assinaturas.filter((x) => x.atendimento_id === req.params.id).at(-1);
  if (!a) return res.status(404).json({ error: "sem assinatura" });
  res.json({ url: `/demo/arquivo/${a.storage_path}`, mime: a.mime });
});
app.get("/demo/arquivo/:id/:nome", (req, res) => {
  const f = arquivos.get(`${req.params.id}/${req.params.nome}`);
  if (!f) return res.sendStatus(404);
  res.type(f.mime).send(f.corpo);
});
app.use(api);

const porta = Number(process.env.PORT) || 10000;
app.listen(porta, () => {
  console.log(`API em MODO DEMONSTRAÇÃO (banco em memória) → http://localhost:${porta}`);
  console.log(`${atendimentos.size} atendimentos de exemplo carregados.`);
});
