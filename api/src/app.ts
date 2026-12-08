import express, { type Request, type Response, type NextFunction } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import type { Store } from "./store";
import {
  validarLinha, ehUuid, ehSha256, ehDataIso, ehEmail,
  MAX_LOTE, MAX_ARQUIVO, MIME_EXT, ORIGENS, PAPEIS, type LinhaAtendimento
} from "./validacao";

export type Config = {
  estacaoId: string;
  /** sha256 (hex) do token do computador. O token em si nunca fica no servidor. */
  estacaoTokenSha256: string;
  /** Origem do painel web (CORS) e para onde o link do convite leva. */
  painelUrl?: string;
};

const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

function bearer(req: Request): string | null {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

/** Envolve handlers async para que erros virem 500 em vez de derrubar o processo. */
const rota = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

export function criarApp(store: Store, cfg: Config) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const hashEsperado = Buffer.from(cfg.estacaoTokenSha256.toLowerCase(), "hex");
  const painelOrigem = cfg.painelUrl ? new URL(cfg.painelUrl).origin : null;

  app.get("/health", (_req, res) => { res.json({ ok: true }); });

  // ---------------- App do computador (token da estação) ----------------

  const estacao = (req: Request, res: Response, next: NextFunction) => {
    const t = bearer(req);
    const h = t ? Buffer.from(sha256(t), "hex") : Buffer.alloc(0);
    if (h.length !== hashEsperado.length || !timingSafeEqual(h, hashEsperado)) {
      return res.status(401).json({ error: "Token do computador inválido" });
    }
    next();
  };

  app.get("/v1/ping", estacao, (_req, res) => { res.json({ ok: true, estacaoId: cfg.estacaoId }); });

  app.post("/v1/sync/atendimentos", estacao, express.json({ limit: "2mb" }), rota(async (req, res) => {
    const entrada = (req.body ?? {}).atendimentos;
    if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > MAX_LOTE) {
      return res.status(400).json({ error: `Envie de 1 a ${MAX_LOTE} atendimentos` });
    }
    const linhas: LinhaAtendimento[] = [];
    for (const x of entrada) {
      const v = validarLinha(x);
      if (typeof v === "string") return res.status(400).json({ error: v });
      linhas.push(v);
    }
    const aceitos = await store.sincronizar(cfg.estacaoId, linhas);
    res.json({ aceitos });
  }));

  app.post(
    "/v1/atendimentos/:id/assinaturas",
    estacao,
    express.raw({ type: Object.keys(MIME_EXT), limit: MAX_ARQUIVO }),
    rota(async (req, res) => {
      const id = req.params.id.toLowerCase();
      const mime = String(req.headers["content-type"] ?? "").split(";")[0].trim();
      const shaInformado = String(req.headers["x-sha256"] ?? "").toLowerCase();
      const origem = String(req.headers["x-origem"] ?? "desconhecida");
      const registradaEm = String(req.headers["x-registrada-em"] ?? "");
      const corpo = req.body;

      if (!ehUuid(id)) return res.status(400).json({ error: "id inválido" });
      if (!MIME_EXT[mime]) return res.status(415).json({ error: "Formato não suportado (PNG, JPG ou PDF)" });
      if (!Buffer.isBuffer(corpo) || corpo.length === 0) return res.status(400).json({ error: "Arquivo vazio" });
      if (!ehSha256(shaInformado)) return res.status(400).json({ error: "x-sha256 inválido" });
      if (!ORIGENS.has(origem)) return res.status(400).json({ error: "x-origem inválida" });
      if (!ehDataIso(registradaEm)) return res.status(400).json({ error: "x-registrada-em inválido" });

      // O hash é recalculado aqui: o que fica registrado é o que realmente chegou.
      const sha = sha256(corpo);
      if (sha !== shaInformado) return res.status(422).json({ error: "Arquivo corrompido no envio (hash não confere)" });

      if (!(await store.atendimentoDaEstacao(id, cfg.estacaoId))) {
        return res.status(409).json({ error: "Atendimento ainda não sincronizado" });
      }
      if (await store.assinaturaExiste(id, sha)) return res.json({ ok: true, jaExistia: true });

      const caminho = `${id}/${sha}.${MIME_EXT[mime]}`;
      await store.enviarArquivo(caminho, corpo, mime);
      await store.registrarAssinatura({
        atendimento_id: id, storage_path: caminho, mime, origem, sha256: sha, tamanho: corpo.length, registrada_em: registradaEm
      });
      res.status(201).json({ ok: true, jaExistia: false });
    })
  );

  // ---------------- Painel web (login do Supabase, só admin) ----------------

  const painel = express.Router();
  painel.use((req, res, next) => {
    const origem = req.headers.origin;
    if (origem && origem === painelOrigem) {
      res.setHeader("Access-Control-Allow-Origin", origem);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE");
      res.setHeader("Access-Control-Max-Age", "600");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  painel.use((req, res, next) => {
    (async () => {
      const jwt = bearer(req);
      const userId = jwt ? await store.usuarioDoJwt(jwt) : null;
      if (!userId) return res.status(401).json({ error: "Sessão expirada. Entre novamente." });
      if ((await store.papel(userId)) !== "admin") return res.status(403).json({ error: "Apenas administradores" });
      res.locals.userId = userId;
      next();
    })().catch(next);
  });

  painel.get("/usuarios", rota(async (_req, res) => { res.json({ usuarios: await store.listarUsuarios() }); }));

  painel.post("/usuarios", express.json({ limit: "10kb" }), rota(async (req, res) => {
    const { email, nome, papel } = req.body ?? {};
    if (!ehEmail(email)) return res.status(400).json({ error: "E-mail inválido" });
    if (!PAPEIS.has(papel)) return res.status(400).json({ error: "Papel inválido" });
    const n = typeof nome === "string" && nome.trim() ? nome.trim().slice(0, 120) : null;
    const id = await store.convidar(email.trim().toLowerCase(), n, papel, cfg.painelUrl ? `${painelOrigem}/` : undefined);
    res.status(201).json({ id });
  }));

  painel.delete("/usuarios/:id", rota(async (req, res) => {
    const id = req.params.id;
    if (!ehUuid(id)) return res.status(400).json({ error: "id inválido" });
    if (id === res.locals.userId) return res.status(400).json({ error: "Você não pode remover o próprio acesso" });
    await store.removerAcesso(id);
    res.sendStatus(204);
  }));

  app.use("/v1/painel", painel);

  // ---------------- Erros ----------------

  app.use((_req, res) => { res.status(404).json({ error: "Rota não encontrada" }); });
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Arquivo muito grande (máx. 15 MB)" });
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "JSON inválido" });
    console.error(err);
    res.status(500).json({ error: "Erro interno" });
  });

  return app;
}
