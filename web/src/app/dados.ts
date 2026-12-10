/**
 * Camada de dados do site. Substitui o processo principal do Electron.
 *
 * Escrita: tudo passa pela API (Render). Cada alteração entra numa fila no navegador
 * (localStorage) e sobe assim que possível; o id é gerado aqui, então reenviar não duplica.
 * Arquivos anexados esperam no IndexedDB (anexos.ts) e sobem depois do atendimento.
 * Leitura: direto do Supabase (RLS), ou da API local no modo demonstração.
 */
import { createClient } from "@supabase/supabase-js";
import { anexoDe, guardarAnexo, listarAnexos, pedirArmazenamentoPersistente, removerAnexo, type AnexoPendente } from "./anexos";

export const DEMO = import.meta.env.VITE_DEMO === "1";
const URL_SB = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE_SB = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(/\/+$/, "");
export const configurado = DEMO || !!(URL_SB && CHAVE_SB);

export const sb = createClient(URL_SB || "http://localhost", CHAVE_SB || "sem-chave", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
});

// ---------------- Tipos ----------------

export type Papel = "leitura" | "recepcao" | "admin";
export type Perfil = { user_id: string; email: string | null; nome: string | null; papel: Papel };
export type Status = "pendente" | "concluido";

export type Atendimento = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  setor: string | null;
  motivo: string | null;
  status: Status;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Só no navegador: alteração ainda não confirmada pela nuvem. */
  local?: boolean;
};

export type NovoAtendimento = { nome: string; cpf: string; telefone: string; setor: string; motivo: string };
export type Sessao = { token: string; expiraEm: number };
export type Assinatura = { url: string; mime: string };
export type AcaoAcesso = "ver_atendimento" | "ver_assinatura" | "exportar_csv" | "exportar_pdf" | "imprimir";

// ---------------- Login ----------------

const CHAVE_DEMO = "protocolo:demo-papel";

/** Mesmos ids da API de demonstração (api/src/dev-memoria.ts). */
export const DEMO_IDS: Record<Papel, string> = {
  recepcao: "d0000000-0000-4000-8000-000000000001",
  leitura: "d0000000-0000-4000-8000-000000000002",
  admin: "d0000000-0000-4000-8000-000000000003"
};

export const demo = {
  papel: (): Papel | null => (sessionStorage.getItem(CHAVE_DEMO) as Papel | null),
  entrar: (p: Papel) => sessionStorage.setItem(CHAVE_DEMO, p),
  sair: () => sessionStorage.removeItem(CHAVE_DEMO)
};

async function tokenAtual(): Promise<string> {
  if (DEMO) {
    const p = demo.papel();
    if (!p) throw new ErroApi("Entre novamente.", 401);
    return `demo-${p}`;
  }
  const { data } = await sb.auth.getSession();
  const t = data.session?.access_token;
  if (!t) throw new ErroApi("Sessão expirada. Entre novamente.", 401);
  return t;
}

// ---------------- HTTP ----------------

export class ErroApi extends Error {
  constructor(msg: string, readonly status = 0) { super(msg); }
  get semConexao() { return this.status === 0; }
}

async function chamar<T>(metodo: string, caminho: string, corpo?: BodyInit, cabecalhos: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + caminho, {
      method: metodo,
      headers: { authorization: `Bearer ${await tokenAtual()}`, ...cabecalhos },
      body: corpo
    });
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    throw new ErroApi("Sem conexão com o servidor.", 0);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ErroApi(json?.error ?? `Erro ${res.status}`, res.status);
  return json as T;
}

export const chamarApi = <T>(metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown) =>
  chamar<T>(metodo, caminho, corpo === undefined ? undefined : JSON.stringify(corpo),
    corpo === undefined ? {} : { "content-type": "application/json" });

/**
 * A API no plano grátis do Render dorme após 15 min sem uso. Enquanto o sistema
 * estiver aberto, um ping a cada 10 min a mantém acordada.
 */
export function manterApiAcordada() {
  const ping = () => { fetch(API_URL + "/health").catch(() => {}); };
  ping();
  const t = setInterval(ping, 10 * 60 * 1000);
  return () => clearInterval(t);
}

// ---------------- Fila local ----------------

const CHAVE_FILA = "protocolo:fila:v1";
const CHAVE_CACHE = "protocolo:cache:v2";

function lerFila(): Record<string, Atendimento> {
  try { return JSON.parse(localStorage.getItem(CHAVE_FILA) ?? "{}"); } catch { return {}; }
}
function gravarFila(f: Record<string, Atendimento>) {
  const texto = JSON.stringify(f);
  try {
    localStorage.setItem(CHAVE_FILA, texto);
  } catch {
    // Sem espaço: a fila vale mais que o cache da lista, que a nuvem refaz. Libera e tenta de novo.
    localStorage.removeItem(CHAVE_CACHE);
    localStorage.setItem(CHAVE_FILA, texto);
  }
  avisar();
}
function enfileirar(a: Atendimento) {
  const f = lerFila();
  f[a.id] = { ...a, local: true };
  gravarFila(f);
}

export type EstadoFila = {
  /** Atendimentos + anexos ainda não confirmados pela nuvem. */
  pendentes: number;
  /** Anexos recusados pela nuvem (não serão reenviados). */
  anexosComErro: number;
  estado: "ok" | "enviando" | "offline" | "erro";
  mensagem: string | null;
  ultimoEnvio: string | null;
};
let anexosNaFila: AnexoPendente[] = [];
const anexosValidos = () => anexosNaFila.filter((x) => !x.erro);
let estadoFila: EstadoFila = { pendentes: Object.keys(lerFila()).length, anexosComErro: 0, estado: "ok", mensagem: null, ultimoEnvio: null };
const ouvintes = new Set<(e: EstadoFila) => void>();
function avisar(parcial: Partial<EstadoFila> = {}) {
  estadoFila = {
    ...estadoFila, ...parcial,
    pendentes: Object.keys(lerFila()).length + anexosValidos().length,
    anexosComErro: anexosNaFila.length - anexosValidos().length
  };
  for (const o of ouvintes) o(estadoFila);
}
/** Relê os anexos guardados (o IndexedDB é assíncrono; guardamos uma cópia da lista). */
async function recontarAnexos() {
  try { anexosNaFila = await listarAnexos(); } catch (e) { console.warn("IndexedDB indisponível", e); anexosNaFila = []; }
  avisar();
}
void recontarAnexos();
pedirArmazenamentoPersistente();
export function observarFila(fn: (e: EstadoFila) => void) {
  ouvintes.add(fn);
  fn(estadoFila);
  return () => { ouvintes.delete(fn); };
}

let enviando: Promise<void> | null = null;

async function enviarAtendimentos() {
  const itens = Object.values(lerFila());
  for (let i = 0; i < itens.length; i += 200) {
    const lote = itens.slice(i, i + 200);
    const { aceitos } = await chamarApi<{ aceitos: string[] }>("POST", "/v1/sync/atendimentos", {
      atendimentos: lote.map(({ local: _l, ...a }) => a)
    });
    const ok = new Set(aceitos);
    const f = lerFila();
    // Só sai da fila se não mudou de novo enquanto enviava.
    for (const a of lote) if (ok.has(a.id) && f[a.id]?.updated_at === a.updated_at) delete f[a.id];
    gravarFila(f);
  }
}

/** Recusas que não mudam tentando de novo (arquivo inválido, formato, tamanho). */
const RECUSA_DEFINITIVA = new Set([400, 413, 415, 422]);

/** Sobe os anexos guardados. Devolve true se algum foi aceito. Sem internet, lança (para a fila marcar offline). */
async function enviarAnexos(): Promise<boolean> {
  let algum = false;
  for (const x of anexosValidos()) {
    try {
      await chamar("POST", `/v1/atendimentos/${x.atendimentoId}/assinaturas`, x.arquivo, {
        "content-type": x.mime, "x-sha256": x.sha256, "x-origem": "anexo", "x-registrada-em": x.registradaEm
      });
    } catch (e) {
      const err = e as ErroApi;
      if (err.status === 409) continue; // atendimento ainda não chegou: tenta na próxima rodada
      if (!RECUSA_DEFINITIVA.has(err.status)) throw err;
      await guardarAnexo({ ...x, erro: err.message });
      continue;
    }
    // Arquivo confirmado: agora sim o atendimento vira "concluído" (a versão mais nova que conhecemos).
    const base = lerFila()[x.atendimentoId] ?? memoria?.linhas.get(x.atendimentoId) ?? x.atendimento;
    const { recebido_em: _r, ...semCursor } = base as Atendimento & { recebido_em?: string };
    enfileirar({ ...semCursor, status: "concluido", updated_at: agora() });
    await removerAnexo(x.chave);
    algum = true;
  }
  await recontarAnexos();
  return algum;
}

/** Sobe a fila para a nuvem. Seguro chamar várias vezes; não lança erro. */
export function sincronizar(): Promise<void> {
  if (enviando) return enviando;
  enviando = (async () => {
    await recontarAnexos();
    if (!Object.keys(lerFila()).length && !anexosValidos().length) { avisar({ estado: "ok", mensagem: null }); return; }
    avisar({ estado: "enviando" });
    try {
      await enviarAtendimentos();
      // O arquivo só sobe depois do atendimento (a API recusa anexo de registro que não conhece).
      if (await enviarAnexos()) await enviarAtendimentos(); // os "concluído" gerados pelos anexos
      const recusados = estadoFila.anexosComErro;
      avisar(recusados
        ? { estado: "erro", mensagem: `${recusados} anexo(s) recusado(s) pela nuvem. Anexe o arquivo de novo.` }
        : { estado: "ok", mensagem: null, ultimoEnvio: new Date().toISOString() });
    } catch (e) {
      const err = e as ErroApi;
      avisar(err.semConexao
        ? { estado: "offline", mensagem: "Sem conexão. Os registros ficam guardados neste navegador e sobem sozinhos." }
        : { estado: "erro", mensagem: err.message });
    }
  })().finally(() => { enviando = null; });
  return enviando;
}

/** Reenvia sozinho: ao voltar a internet, ao voltar para a aba e a cada 30 s se houver fila. */
export function iniciarSincronizacao() {
  void sincronizar();
  const tentar = () => { if (Object.keys(lerFila()).length) void sincronizar(); };
  const t = setInterval(tentar, 30_000);
  window.addEventListener("online", tentar);
  window.addEventListener("focus", tentar);
  return () => { clearInterval(t); window.removeEventListener("online", tentar); window.removeEventListener("focus", tentar); };
}

// ---------------- Leitura ----------------

const COLUNAS = "id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at, recebido_em";

/**
 * Busca incremental: baixar a lista inteira a cada 20 s estouraria a franquia de tráfego do
 * Supabase em poucos meses. A primeira carga traz tudo; depois só vem o que a nuvem recebeu
 * desde o último `recebido_em` visto (hora do servidor, não do computador), incluindo excluídos.
 */
type Remoto = Atendimento & { recebido_em: string };
type Cache = { v: 2; linhas: Remoto[]; completaEm: number };
/** Folga para transações que gravaram antes, mas confirmaram depois da consulta anterior. */
const FOLGA_MS = 2 * 60_000;
/** De tempos em tempos, refaz a lista inteira (reconciliação). */
const COMPLETA_A_CADA_MS = 6 * 60 * 60_000;
const POR_PAGINA = 1000;

let memoria: { linhas: Map<string, Remoto>; completaEm: number } | null = null;

function lerCache(): typeof memoria {
  if (memoria) return memoria;
  localStorage.removeItem("protocolo:cache:v1"); // formato antigo (sem recebido_em)
  try {
    const c = JSON.parse(localStorage.getItem(CHAVE_CACHE) ?? "null") as Cache | null;
    if (c?.v === 2) memoria = { linhas: new Map(c.linhas.map((a) => [a.id, a])), completaEm: c.completaEm };
  } catch { /* cache corrompido: refaz da nuvem */ }
  return memoria;
}

function gravarCache() {
  if (!memoria) return;
  const c: Cache = { v: 2, linhas: [...memoria.linhas.values()], completaEm: memoria.completaEm };
  // Cache cheio (cota do navegador) não pode transformar uma busca bem-sucedida em "sem conexão".
  try { localStorage.setItem(CHAVE_CACHE, JSON.stringify(c)); } catch (e) { console.warn("cache da lista não gravado", e); }
}

async function buscarPagina(desde: string | null, de: number): Promise<Remoto[]> {
  if (DEMO) {
    if (de > 0) return [];
    const res = await fetch(API_URL + "/demo/atendimentos" + (desde ? "?desde=" + encodeURIComponent(desde) : ""));
    if (!res.ok) throw new ErroApi("API de demonstração fora do ar (rode npm run dev:memoria na pasta api).", res.status);
    return res.json();
  }
  let q = sb.from("atendimentos").select(COLUNAS);
  q = desde ? q.gt("recebido_em", desde).order("recebido_em").order("id")
    : q.is("deleted_at", null).order("created_at", { ascending: false }).order("id");
  const { data, error } = await q.range(de, de + POR_PAGINA - 1);
  if (error) throw new ErroApi(error.message, 500);
  return data as Remoto[];
}

async function buscarTudo(desde: string | null): Promise<Remoto[]> {
  const todos: Remoto[] = [];
  for (let de = 0; ; de += POR_PAGINA) {
    const pagina = await buscarPagina(desde, de);
    todos.push(...pagina);
    if (pagina.length < POR_PAGINA) return todos;
  }
}

async function atualizarCache(): Promise<void> {
  const c = lerCache();
  if (!c || Date.now() - c.completaEm > COMPLETA_A_CADA_MS) {
    const linhas = await buscarTudo(null);
    memoria = { linhas: new Map(linhas.map((a) => [a.id, a])), completaEm: Date.now() };
  } else {
    let maior = "";
    for (const a of c.linhas.values()) if (a.recebido_em > maior) maior = a.recebido_em;
    const desde = maior ? new Date(Date.parse(maior) - FOLGA_MS).toISOString() : new Date(0).toISOString();
    for (const a of await buscarTudo(desde)) {
      const atual = c.linhas.get(a.id);
      if (atual && atual.recebido_em > a.recebido_em) continue;
      if (a.deleted_at) c.linhas.delete(a.id);
      else c.linhas.set(a.id, a);
    }
  }
  gravarCache();
}

/** Várias telas pedem a lista ao mesmo tempo: uma consulta só, compartilhada. */
let atualizando: Promise<void> | null = null;
function listarRemotos(): Promise<Remoto[]> {
  atualizando ??= atualizarCache().finally(() => { atualizando = null; });
  return atualizando.then(() => [...(memoria?.linhas.values() ?? [])]);
}

/** Lista da nuvem + o que ainda está na fila deste navegador. Sem internet, mostra a última cópia. */
export async function listar(): Promise<{ lista: Atendimento[]; offline: boolean }> {
  let remotos: Atendimento[];
  let offline = false;
  try {
    remotos = await listarRemotos();
  } catch (e) {
    offline = true;
    remotos = [...(lerCache()?.linhas.values() ?? [])];
    if (!(e instanceof ErroApi) || !e.semConexao) console.warn(e);
  }
  const m = new Map(remotos.map((a) => [a.id, a]));
  for (const a of Object.values(lerFila())) {
    const r = m.get(a.id);
    if (!r || a.updated_at >= r.updated_at) m.set(a.id, { ...a, status: r?.status === "concluido" ? "concluido" : a.status });
  }
  // Anexo guardado e ainda não enviado: para a recepção, o atendimento já está assinado.
  for (const x of anexosValidos()) {
    const a = m.get(x.atendimentoId);
    if (a) m.set(a.id, { ...a, status: "concluido", local: true });
  }
  const lista = [...m.values()].filter((a) => !a.deleted_at).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { lista, offline };
}

// ---------------- Escrita ----------------

const agora = () => new Date().toISOString();

export async function criar(d: NovoAtendimento): Promise<Atendimento> {
  const t = agora();
  const a: Atendimento = {
    id: crypto.randomUUID(), nome: d.nome.trim().replace(/\s+/g, " "), cpf: d.cpf, telefone: d.telefone,
    setor: d.setor, motivo: d.motivo.trim(), status: "pendente", created_at: t, updated_at: t, deleted_at: null
  };
  enfileirar(a);
  void sincronizar(); // não espera: a API pode estar acordando
  return a;
}

export async function excluir(a: Atendimento) {
  const t = agora();
  enfileirar({ ...a, deleted_at: t, updated_at: t });
  void sincronizar();
}

/** Garante que o atendimento já está na nuvem (o QR e o anexo dependem disso). */
async function garantirNaNuvem(id: string) {
  await sincronizar();
  if (lerFila()[id]) {
    throw new ErroApi(estadoFila.estado === "offline"
      ? "Sem conexão: não dá para gerar o QR agora. Imprima a ficha para assinatura em papel e anexe depois."
      : estadoFila.mensagem ?? "Não foi possível enviar o atendimento.", 0);
  }
}

export async function gerarSessao(id: string): Promise<Sessao> {
  await garantirNaNuvem(id);
  const r = await chamarApi<{ token: string; expiraEm: string }>("POST", `/v1/atendimentos/${id}/sessao`);
  return { token: r.token, expiraEm: Date.parse(r.expiraEm) };
}

export const linkAssinatura = (s: Sessao) => `${location.origin}/assinar/?t=${s.token}`;

export async function statusNaNuvem(id: string): Promise<Status | null> {
  try { return (await chamarApi<{ status: Status }>("GET", `/v1/atendimentos/${id}/status`)).status; }
  catch { return null; }
}

const TIPOS_ANEXO: Record<string, string> = { "image/png": "image/png", "image/jpeg": "image/jpeg", "application/pdf": "application/pdf" };

export async function anexar(a: Atendimento, arquivo: File) {
  const mime = TIPOS_ANEXO[arquivo.type];
  if (!mime) throw new ErroApi("Formato não suportado. Use PNG, JPG ou PDF.", 415);
  if (arquivo.size > 15 * 1024 * 1024) throw new ErroApi("Arquivo muito grande (máx. 15 MB).", 413);
  const corpo = await arquivo.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", corpo))].map((b) => b.toString(16).padStart(2, "0")).join("");
  // Guarda no navegador antes de qualquer envio: sem internet, sobe depois sozinho.
  const { local: _l, ...atendimento } = a;
  try {
    await guardarAnexo({
      chave: `${a.id}:${sha}`, atendimentoId: a.id, atendimento, mime, sha256: sha,
      registradaEm: agora(), arquivo: new Blob([corpo], { type: mime })
    });
  } catch (e) {
    throw new ErroApi("Não foi possível guardar o arquivo neste navegador (espaço em disco ou modo anônimo).", 0);
  }
  await recontarAnexos();
  void sincronizar(); // não espera: a API pode estar acordando
}

// ---------------- Assinaturas e log de acesso ----------------

export async function assinatura(id: string): Promise<Assinatura | null> {
  // Anexo que ainda não subiu: mostra a cópia guardada neste navegador.
  const local = await anexoDe(id).catch(() => null);
  if (local) return { url: URL.createObjectURL(local.arquivo), mime: local.mime };
  if (DEMO) {
    const res = await fetch(`${API_URL}/demo/assinaturas/${id}`);
    return res.ok ? res.json() : null;
  }
  const { data } = await sb.from("assinaturas").select("storage_path, mime").eq("atendimento_id", id)
    .order("registrada_em", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const { data: link } = await sb.storage.from("assinaturas").createSignedUrl(data.storage_path, 300);
  if (!link) return null;
  void registrarAcesso("ver_assinatura", id);
  return { url: link.signedUrl, mime: data.mime };
}

/** Assinaturas (só imagens) de vários atendimentos, para o relatório em PDF. */
export async function assinaturasEmLote(ids: string[]): Promise<Map<string, string>> {
  const out = await assinaturasDaNuvem(ids);
  for (const x of anexosValidos()) {
    if (ids.includes(x.atendimentoId) && x.mime.startsWith("image/")) out.set(x.atendimentoId, URL.createObjectURL(x.arquivo));
  }
  return out;
}

async function assinaturasDaNuvem(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (DEMO) {
    await Promise.all(ids.map(async (id) => { const a = await assinatura(id); if (a?.mime.startsWith("image/")) out.set(id, a.url); }));
    return out;
  }
  const ultimos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("assinaturas").select("atendimento_id, storage_path, mime, registrada_em")
      .in("atendimento_id", ids.slice(i, i + 200)).like("mime", "image/%").order("registrada_em", { ascending: true });
    for (const r of data ?? []) ultimos.set(r.atendimento_id, r.storage_path);
  }
  const caminhos = [...ultimos.values()];
  for (let i = 0; i < caminhos.length; i += 200) {
    const { data } = await sb.storage.from("assinaturas").createSignedUrls(caminhos.slice(i, i + 200), 600);
    const porCaminho = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
    for (const [id, c] of ultimos) { const u = porCaminho.get(c); if (u) out.set(id, u); }
  }
  return out;
}

/** Log de acessos (LGPD). Falha aqui não atrapalha o uso. */
export async function registrarAcesso(acao: AcaoAcesso, atendimentoId?: string | null, detalhes?: Record<string, unknown>) {
  if (DEMO) return;
  const { error } = await sb.from("acessos_log").insert({ acao, atendimento_id: atendimentoId ?? null, detalhes: detalhes ?? null });
  if (error) console.warn("log de acesso:", error.message);
}
