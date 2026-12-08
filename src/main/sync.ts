/**
 * Envio dos dados locais para a nuvem (API no Render → Supabase).
 *
 * O SQLite local continua sendo a fonte da verdade: o app registra tudo
 * sem internet e este módulo sobe o que estiver pendente quando a nuvem
 * estiver acessível. Não depende do Electron (testável com node:sqlite).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { getDb } from "./db";

export type ConfigNuvem = { apiUrl: string; token: string };

export type EstadoNuvem = {
  estado: "desligado" | "sincronizando" | "ok" | "offline" | "erro";
  /** Registros e arquivos que ainda não subiram. */
  pendentes: number;
  /** Itens que a nuvem recusou e não serão reenviados sozinhos. */
  comErro: number;
  ultimoSync: string | null;
  mensagem: string | null;
};

export class HttpErro extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".pdf": "application/pdf" };
const LOTE = 100;
const TIMEOUT_HEALTH_MS = 90_000; // o plano grátis do Render pode levar ~1 min para "acordar"
const TIMEOUT_MS = 60_000;

type Opcoes = {
  obterConfig: () => ConfigNuvem | null;
  online?: () => boolean;
  fetch?: typeof fetch;
  aoMudar?: (e: EstadoNuvem) => void;
};

type Linha = {
  id: string; nome: string; cpf: string; telefone: string; setor: string | null; motivo: string | null;
  status: string; created_at: string; updated_at: string; deleted_at: string | null;
};

export async function requisicao(
  cfg: ConfigNuvem,
  metodo: "GET" | "POST",
  caminho: string,
  opts: { json?: unknown; corpo?: Buffer; headers?: Record<string, string>; timeoutMs?: number; fetch?: typeof fetch } = {}
): Promise<any> {
  const f = opts.fetch ?? fetch;
  const headers: Record<string, string> = { authorization: `Bearer ${cfg.token}`, ...opts.headers };
  let body: BodyInit | undefined;
  if (opts.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(opts.json); }
  else if (opts.corpo) body = new Uint8Array(opts.corpo);
  const res = await f(cfg.apiUrl.replace(/\/+$/, "") + caminho, {
    method: metodo, headers, body, signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS)
  });
  const dados = await res.json().catch(() => null);
  if (!res.ok) throw new HttpErro(res.status, dados?.error ?? res.statusText ?? `HTTP ${res.status}`);
  return dados;
}

/** Confere se a API responde e aceita o token. Retorna o id do computador na nuvem. */
export async function testarConexao(cfg: ConfigNuvem, f?: typeof fetch): Promise<string> {
  await requisicao(cfg, "GET", "/health", { timeoutMs: TIMEOUT_HEALTH_MS, fetch: f });
  const r = await requisicao(cfg, "GET", "/v1/ping", { fetch: f });
  return String(r?.estacaoId ?? "");
}

export class Sincronizador {
  private atual: EstadoNuvem = { estado: "desligado", pendentes: 0, comErro: 0, ultimoSync: null, mensagem: null };
  private emAndamento: Promise<EstadoNuvem> | null = null;
  private repetir = false;

  constructor(private opts: Opcoes) {}

  estado(): EstadoNuvem {
    return { ...this.atual, ...this.contar() };
  }

  /** Põe de volta na fila os itens que a nuvem recusou (ex.: depois de corrigir a configuração). */
  reenviarComErro() {
    const d = getDb();
    d.exec("UPDATE atendimentos SET sync_status = 'pendente', sync_erro = NULL WHERE sync_status = 'erro'");
    d.exec("UPDATE assinaturas_locais SET erro = NULL WHERE enviado_em IS NULL AND erro IS NOT NULL");
  }

  /** Roda um ciclo de envio. Chamadas simultâneas compartilham o mesmo ciclo. */
  rodar(): Promise<EstadoNuvem> {
    if (this.emAndamento) { this.repetir = true; return this.emAndamento; }
    this.emAndamento = (async () => {
      let e: EstadoNuvem;
      // Se algo mudou durante o envio, roda mais uma vez para não esperar o próximo ciclo.
      do { this.repetir = false; e = await this.executar(); } while (this.repetir && e.estado === "ok");
      return e;
    })().finally(() => { this.emAndamento = null; });
    return this.emAndamento;
  }

  private mudar(parcial: Partial<EstadoNuvem>) {
    this.atual = { ...this.atual, ...parcial, ...this.contar() };
    this.opts.aoMudar?.(this.atual);
    return this.atual;
  }

  private contar() {
    const d = getDb();
    const r = d.prepare(`
      SELECT
        (SELECT count(*) FROM atendimentos WHERE sync_status <> 'enviado')
          + (SELECT count(*) FROM assinaturas_locais WHERE enviado_em IS NULL) AS pendentes,
        (SELECT count(*) FROM atendimentos WHERE sync_status = 'erro')
          + (SELECT count(*) FROM assinaturas_locais WHERE enviado_em IS NULL AND erro IS NOT NULL) AS comErro
    `).get() as { pendentes: number; comErro: number };
    return { pendentes: Number(r.pendentes), comErro: Number(r.comErro) };
  }

  private async executar(): Promise<EstadoNuvem> {
    const cfg = this.opts.obterConfig();
    if (!cfg) return this.mudar({ estado: "desligado", mensagem: null });
    if (this.opts.online && !this.opts.online()) return this.mudar({ estado: "offline", mensagem: "Sem internet" });

    this.mudar({ estado: "sincronizando", mensagem: null });
    try {
      await requisicao(cfg, "GET", "/health", { timeoutMs: TIMEOUT_HEALTH_MS, fetch: this.opts.fetch });
      await this.enviarRegistros(cfg);
      await this.enviarArquivos(cfg);
      this.limparLocais();
      const c = this.contar();
      return this.mudar({
        estado: "ok",
        ultimoSync: new Date().toISOString(),
        mensagem: c.comErro ? `${c.comErro} item(ns) recusado(s) pela nuvem` : null
      });
    } catch (e) {
      if (e instanceof HttpErro && e.status === 401) {
        return this.mudar({ estado: "erro", mensagem: "A nuvem recusou o token deste computador. Confira em Nuvem." });
      }
      if (e instanceof HttpErro) return this.mudar({ estado: "erro", mensagem: `Erro da nuvem: ${e.message}` });
      return this.mudar({ estado: "offline", mensagem: "Não foi possível falar com a nuvem" });
    }
  }

  // ---------------- 1. Registros ----------------

  private async enviarRegistros(cfg: ConfigNuvem) {
    const d = getDb();
    const pendentes = d.prepare(`
      SELECT id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at
      FROM atendimentos WHERE sync_status = 'pendente' ORDER BY updated_at LIMIT ${LOTE}`);
    // Só marca como enviado se o registro não mudou durante o envio.
    const marcar = d.prepare(`
      UPDATE atendimentos SET sync_status = 'enviado', synced_at = ?, sync_erro = NULL
      WHERE id = ? AND updated_at = ? AND sync_status = 'pendente'`);
    const marcarErro = d.prepare("UPDATE atendimentos SET sync_status = 'erro', sync_erro = ? WHERE id = ? AND updated_at = ?");

    for (let voltas = 0; voltas < 1000; voltas++) {
      const lote = pendentes.all() as Linha[];
      if (!lote.length) return;
      let aceitos: string[];
      try {
        aceitos = await this.postarLote(cfg, lote);
      } catch (e) {
        if (!(e instanceof HttpErro && e.status === 400)) throw e;
        // Algum registro do lote foi recusado: manda um a um para isolar o problemático.
        aceitos = [];
        for (const l of lote) {
          try { aceitos.push(...await this.postarLote(cfg, [l])); }
          catch (e1) {
            if (!(e1 instanceof HttpErro && e1.status === 400)) throw e1;
            marcarErro.run(e1.message, l.id, l.updated_at);
          }
        }
      }
      const agora = new Date().toISOString();
      const ok = new Set(aceitos);
      for (const l of lote) {
        if (ok.has(l.id)) marcar.run(agora, l.id, l.updated_at);
        else marcarErro.run("Recusado pela nuvem (registro pertence a outro computador?)", l.id, l.updated_at);
      }
    }
  }

  private async postarLote(cfg: ConfigNuvem, lote: Linha[]): Promise<string[]> {
    const r = await requisicao(cfg, "POST", "/v1/sync/atendimentos", { json: { atendimentos: lote }, fetch: this.opts.fetch });
    return Array.isArray(r?.aceitos) ? r.aceitos.map(String) : [];
  }

  // ---------------- 2. Arquivos de assinatura ----------------

  private async enviarArquivos(cfg: ConfigNuvem) {
    const d = getDb();
    const arquivos = d.prepare(`
      SELECT f.id, f.atendimento_id, f.path, f.origem, f.registrada_em
      FROM assinaturas_locais f JOIN atendimentos a ON a.id = f.atendimento_id
      WHERE f.enviado_em IS NULL AND f.erro IS NULL AND a.synced_at IS NOT NULL
      ORDER BY f.id`).all() as { id: number; atendimento_id: string; path: string; origem: string; registrada_em: string }[];
    const marcar = d.prepare("UPDATE assinaturas_locais SET enviado_em = ?, erro = NULL WHERE id = ?");
    const marcarErro = d.prepare("UPDATE assinaturas_locais SET erro = ? WHERE id = ?");

    for (const a of arquivos) {
      const mime = MIME[path.extname(a.path).toLowerCase()];
      if (!mime) { marcarErro.run("Formato de arquivo não suportado", a.id); continue; }
      let conteudo: Buffer;
      try { conteudo = fs.readFileSync(a.path); }
      catch { marcarErro.run("Arquivo não encontrado no computador", a.id); continue; }
      if (!conteudo.length) { marcarErro.run("Arquivo vazio", a.id); continue; }

      try {
        await requisicao(cfg, "POST", `/v1/atendimentos/${a.atendimento_id}/assinaturas`, {
          corpo: conteudo,
          headers: {
            "content-type": mime,
            "x-sha256": createHash("sha256").update(conteudo).digest("hex"),
            "x-origem": a.origem,
            "x-registrada-em": a.registrada_em
          },
          timeoutMs: 120_000,
          fetch: this.opts.fetch
        });
        marcar.run(new Date().toISOString(), a.id);
      } catch (e) {
        if (e instanceof HttpErro && e.status === 409) continue; // registro ainda não chegou; tenta no próximo ciclo
        if (e instanceof HttpErro && [400, 413, 415].includes(e.status)) { marcarErro.run(e.message, a.id); continue; }
        throw e; // 422 (corrompido no caminho), 5xx ou rede: tenta de novo depois
      }
    }
  }

  // ---------------- 3. Limpeza local ----------------

  /**
   * Apaga do computador o que já está garantido na nuvem e não aparece mais na tela:
   * anexos substituídos por um mais novo e atendimentos excluídos.
   */
  private limparLocais() {
    const d = getDb();
    const rm = (p: string | null) => { if (p) fs.rmSync(p, { force: true }); };

    const substituidos = d.prepare(`
      SELECT f.id, f.path FROM assinaturas_locais f JOIN atendimentos a ON a.id = f.atendimento_id
      WHERE f.enviado_em IS NOT NULL AND a.deleted_at IS NULL
        AND (a.assinatura_path IS NULL OR a.assinatura_path <> f.path)`).all() as { id: number; path: string }[];
    const apagarArquivo = d.prepare("DELETE FROM assinaturas_locais WHERE id = ?");
    for (const f of substituidos) { rm(f.path); apagarArquivo.run(f.id); }

    const excluidos = d.prepare(`
      SELECT a.id, a.assinatura_path FROM atendimentos a
      WHERE a.deleted_at IS NOT NULL AND a.sync_status = 'enviado'
        AND NOT EXISTS (SELECT 1 FROM assinaturas_locais f
                        WHERE f.atendimento_id = a.id AND f.enviado_em IS NULL AND f.erro IS NULL)`)
      .all() as { id: string; assinatura_path: string | null }[];
    const arquivosDe = d.prepare("SELECT path FROM assinaturas_locais WHERE atendimento_id = ?");
    const apagarArquivosDe = d.prepare("DELETE FROM assinaturas_locais WHERE atendimento_id = ?");
    const apagarAtendimento = d.prepare("DELETE FROM atendimentos WHERE id = ?");
    for (const a of excluidos) {
      for (const f of arquivosDe.all(a.id) as { path: string }[]) rm(f.path);
      rm(a.assinatura_path);
      apagarArquivosDe.run(a.id);
      apagarAtendimento.run(a.id);
    }
  }
}
