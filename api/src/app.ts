import express, { type Request, type Response, type NextFunction } from "express";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Store } from "./store";
import {
  validarLinha, ehUuid, ehSha256, ehDataIso, ehEmail, ehPng, ehTokenSessao, mascararCpf, mascararTelefone,
  MAX_LOTE, MAX_ARQUIVO, MAX_ASSINATURA_CELULAR, MIME_EXT, ORIGENS, PAPEIS, PAPEIS_ESCRITA, type LinhaAtendimento
} from "./validacao";

export type Config = {
  estacaoId: string;
  /** sha256 (hex) do token do app .exe. Opcional: sem ele, só o site (login) escreve. */
  estacaoTokenSha256?: string;
  /** Origens do site (CORS). Ex.: ["https://protocolo.pages.dev", "http://localhost:5173"]. */
  origens: string[];
  /** Para onde o link do e-mail de convite leva. */
  linkConvite?: string;
  /** Validade do QR code (ms). */
  sessaoMs?: number;
  /** Limite de requisições por minuto, por IP, nas rotas públicas do celular. */
  limitePublicoPorMin?: number;
};

const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

function bearer(req: Request): string | null {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

/** Envolve handlers async para que erros virem 500 em vez de derrubar o processo. */
const rota = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

/** Limite simples em memória (a API roda numa instância só). */
function limitador(porMinuto: number) {
  const contas = new Map<string, { n: number; desde: number }>();
  setInterval(() => {
    const corte = Date.now() - 60_000;
    for (const [ip, c] of contas) if (c.desde < corte) contas.delete(ip);
  }, 60_000).unref();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip ?? "?";
    const agora = Date.now();
    const c = contas.get(ip);
    if (!c || agora - c.desde > 60_000) contas.set(ip, { n: 1, desde: agora });
    else if (++c.n > porMinuto) return res.status(429).json({ error: "Muitas tentativas. Aguarde um minuto." });
    next();
  };
}

const MSG_SESSAO_INVALIDA = "Link inválido ou expirado. Peça um novo QR code na recepção.";
const MSG_JA_ASSINADO = "Este atendimento já foi assinado.";

export function criarApp(store: Store, cfg: Config) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const hashEstacao = cfg.estacaoTokenSha256 ? Buffer.from(cfg.estacaoTokenSha256.toLowerCase(), "hex") : null;
  const origens = new Set(cfg.origens.map((o) => new URL(o).origin));
  const sessaoMs = cfg.sessaoMs ?? 5 * 60 * 1000;
  const publico = limitador(cfg.limitePublicoPorMin ?? 60);

  app.get("/health", (_req, res) => { res.json({ ok: true }); });

  // ---------------- CORS: só o próprio site ----------------

  app.use("/v1", (req, res, next) => {
    const origem = req.headers.origin;
    if (origem && origens.has(origem)) {
      res.setHeader("Access-Control-Allow-Origin", origem);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "authorization, content-type, x-sha256, x-origem, x-registrada-em");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE");
      res.setHeader("Access-Control-Max-Age", "600");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  // ---------------- Autenticação ----------------

  const ehTokenEstacao = (t: string) => {
    if (!hashEstacao) return false;
    const h = Buffer.from(sha256(t), "hex");
    return h.length === hashEstacao.length && timingSafeEqual(h, hashEstacao);
  };

  /** Quem pode gravar: o app .exe (token da estação) ou usuário do site com papel de escrita. */
  const escritor = (req: Request, res: Response, next: NextFunction) => {
    (async () => {
      const t = bearer(req);
      if (!t) return res.status(401).json({ error: "Entre novamente." });
      if (ehTokenEstacao(t)) { res.locals.userId = null; return next(); }
      const userId = await store.usuarioDoJwt(t);
      if (!userId) return res.status(401).json({ error: "Sessão expirada. Entre novamente." });
      const papel = await store.papel(userId);
      if (!papel || !PAPEIS_ESCRITA.has(papel)) {
        return res.status(403).json({ error: "Seu usuário não tem permissão para registrar atendimentos." });
      }
      res.locals.userId = userId;
      next();
    })().catch(next);
  };

  const admin = (req: Request, res: Response, next: NextFunction) => {
    (async () => {
      const jwt = bearer(req);
      const userId = jwt ? await store.usuarioDoJwt(jwt) : null;
      if (!userId) return res.status(401).json({ error: "Sessão expirada. Entre novamente." });
      if ((await store.papel(userId)) !== "admin") return res.status(403).json({ error: "Apenas administradores" });
      res.locals.userId = userId;
      next();
    })().catch(next);
  };

  // ---------------- Recepção (site ou app .exe) ----------------

  app.get("/v1/ping", escritor, (_req, res) => { res.json({ ok: true, estacaoId: cfg.estacaoId }); });

  app.post("/v1/sync/atendimentos", escritor, express.json({ limit: "2mb" }), rota(async (req, res) => {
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
    const aceitos = await store.sincronizar(cfg.estacaoId, linhas, res.locals.userId);
    res.json({ aceitos });
  }));

  app.post(
    "/v1/atendimentos/:id/assinaturas",
    escritor,
    express.raw({ type: Object.keys(MIME_EXT), limit: MAX_ARQUIVO }),
    rota(async (req, res) => {
      const id = String(req.params.id).toLowerCase();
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

  /** Gera o QR code: um token novo de uso único, válido por alguns minutos. Os anteriores deixam de valer. */
  app.post("/v1/atendimentos/:id/sessao", escritor, rota(async (req, res) => {
    const id = String(req.params.id).toLowerCase();
    if (!ehUuid(id)) return res.status(400).json({ error: "id inválido" });
    const token = randomBytes(32).toString("base64url");
    const expiraEm = new Date(Date.now() + sessaoMs).toISOString();
    const r = await store.criarSessao(id, sha256(token), expiraEm, res.locals.userId);
    if (r === "nao_encontrado") return res.status(409).json({ error: "Atendimento ainda não sincronizado" });
    if (r === "ja_assinado") return res.status(409).json({ error: MSG_JA_ASSINADO, jaAssinado: true });
    res.status(201).json({ token, expiraEm });
  }));

  /** O site consulta enquanto o QR está na tela, para saber quando o celular assinou. */
  app.get("/v1/atendimentos/:id/status", escritor, rota(async (req, res) => {
    const id = String(req.params.id).toLowerCase();
    if (!ehUuid(id)) return res.status(400).json({ error: "id inválido" });
    const a = await store.statusAtendimento(id);
    if (!a) return res.status(404).json({ error: "Atendimento não encontrado" });
    res.json({ status: a.status, excluido: !!a.deleted_at });
  }));

  // ---------------- Celular (público, protegido pelo token do QR) ----------------

  app.get("/v1/assinar/:token", publico, rota(async (req, res) => {
    const token = String(req.params.token);
    if (!ehTokenSessao(token)) return res.status(404).json({ error: MSG_SESSAO_INVALIDA });
    const s = await store.lerSessao(sha256(token));
    if ("erro" in s) {
      return s.erro === "ja_assinado"
        ? res.status(409).json({ error: MSG_JA_ASSINADO })
        : res.status(404).json({ error: MSG_SESSAO_INVALIDA });
    }
    res.setHeader("Cache-Control", "no-store");
    // O link circula fora da rede local: CPF e telefone vão mascarados, o suficiente para a pessoa se reconhecer.
    res.json({
      atendimento: {
        nome: s.nome, cpf: mascararCpf(s.cpf), telefone: mascararTelefone(s.telefone), setor: s.setor, motivo: s.motivo
      },
      expiraEm: s.expira_em
    });
  }));

  app.post(
    "/v1/assinar/:token",
    publico,
    express.raw({ type: "image/png", limit: MAX_ASSINATURA_CELULAR }),
    rota(async (req, res) => {
      const token = String(req.params.token);
      if (!ehTokenSessao(token)) return res.status(404).json({ error: MSG_SESSAO_INVALIDA });
      const corpo = req.body;
      if (!Buffer.isBuffer(corpo) || !ehPng(corpo)) return res.status(400).json({ error: "Assinatura ausente ou em formato inválido" });

      const tokenSha = sha256(token);
      const s = await store.lerSessao(tokenSha);
      if ("erro" in s) {
        return s.erro === "ja_assinado"
          ? res.status(409).json({ error: MSG_JA_ASSINADO })
          : res.status(404).json({ error: MSG_SESSAO_INVALIDA });
      }

      const sha = sha256(corpo);
      const caminho = `${s.atendimento_id}/${sha}.png`;
      await store.enviarArquivo(caminho, corpo, "image/png");
      // A função do banco revalida a sessão com trava: dois envios ao mesmo tempo não concluem duas vezes.
      const r = await store.concluirSessao(tokenSha, { storage_path: caminho, mime: "image/png", sha256: sha, tamanho: corpo.length });
      if ("erro" in r) {
        return r.erro === "ja_assinado"
          ? res.status(409).json({ error: MSG_JA_ASSINADO })
          : res.status(404).json({ error: MSG_SESSAO_INVALIDA });
      }
      res.status(201).json({ ok: true });
    })
  );

  // ---------------- Administração (só admin) ----------------

  const painel = express.Router();
  painel.use(admin);

  painel.get("/usuarios", rota(async (_req, res) => { res.json({ usuarios: await store.listarUsuarios() }); }));

  painel.post("/usuarios", express.json({ limit: "10kb" }), rota(async (req, res) => {
    const { email, nome, papel } = req.body ?? {};
    if (!ehEmail(email)) return res.status(400).json({ error: "E-mail inválido" });
    if (!PAPEIS.has(papel)) return res.status(400).json({ error: "Papel inválido" });
    const n = typeof nome === "string" && nome.trim() ? nome.trim().slice(0, 120) : null;
    const id = await store.convidar(email.trim().toLowerCase(), n, papel, cfg.linkConvite);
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
    if (err?.type === "entity.too.large") return res.status(413).json({ error: "Arquivo muito grande" });
    if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "JSON inválido" });
    console.error(err);
    res.status(500).json({ error: "Erro interno" });
  });

  return app;
}
