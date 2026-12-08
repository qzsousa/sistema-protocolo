import express from "express";
import { Server } from "socket.io";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { q, concluirAtendimento, type Atendimento } from "./db";
import { nuvem } from "./nuvem";

type Session = { atendimentoId: string; token: string; expiresAt: number };

const SESSAO_MS = 5 * 60 * 1000;
const PNG_PREFIX = "data:image/png;base64,";

// Indexado por token: busca O(1) em vez de varrer todas as sessões.
const sessions = new Map<string, Session>();
let ioInstance: Server | null = null;
let currentPort = 3000;

export function getCurrentPort() { return currentPort; }

function sessaoValida(token: string): Session | null {
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expiresAt < Date.now()) { sessions.delete(token); return null; }
  return s;
}

function limparExpiradas() {
  const agora = Date.now();
  for (const [t, s] of sessions) if (s.expiresAt < agora) sessions.delete(t);
}

export function createLocalServer(port: number, mobileDir: string): Promise<{ port: number; server: http.Server; io: Server }> {
  return new Promise((resolve, reject) => {
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "5mb" }));
    app.use(express.static(mobileDir, { maxAge: "1h", index: "index.html" }));

    app.get("/session/:token", (req, res) => {
      const s = sessaoValida(req.params.token);
      if (!s) return res.status(404).json({ error: "Sessão inválida ou expirada" });
      const row = q().porId.get(s.atendimentoId) as Atendimento | undefined;
      if (!row) return res.status(404).json({ error: "Atendimento não encontrado" });
      if (row.status === "concluido") return res.status(409).json({ error: "Este atendimento já foi assinado" });
      const { nome, cpf, telefone, setor, motivo } = row;
      res.json({ atendimento: { nome, cpf, telefone, setor, motivo }, expiresAt: s.expiresAt });
    });

    app.post("/session/:token/assinatura", (req, res) => {
      const s = sessaoValida(req.params.token);
      if (!s) return res.status(404).json({ error: "Sessão inválida ou expirada" });
      const { dataUrl } = (req.body ?? {}) as { dataUrl?: string };
      if (typeof dataUrl !== "string" || !dataUrl.startsWith(PNG_PREFIX)) {
        return res.status(400).json({ error: "Assinatura ausente ou em formato inválido" });
      }
      const row = q().porId.get(s.atendimentoId) as Atendimento | undefined;
      if (!row) return res.status(404).json({ error: "Atendimento não encontrado" });
      if (row.status === "concluido") return res.status(409).json({ error: "Este atendimento já foi assinado" });
      const dir = path.join(process.env.USER_DATA!, "assinaturas");
      fs.mkdirSync(dir, { recursive: true });
      const filePath = path.join(dir, `${s.atendimentoId}-${Date.now()}.png`);
      fs.writeFileSync(filePath, Buffer.from(dataUrl.slice(PNG_PREFIX.length), "base64"));
      concluirAtendimento(s.atendimentoId, filePath, "celular");
      nuvem.cutucar();
      // Token de uso único: invalida todas as sessões deste atendimento.
      for (const [t, x] of sessions) if (x.atendimentoId === s.atendimentoId) sessions.delete(t);
      ioInstance?.emit("assinatura:concluida", { atendimentoId: s.atendimentoId });
      res.json({ ok: true });
    });

    const server = http.createServer(app);
    const io = new Server(server, { cors: { origin: "*" } });
    const pronto = () => {
      ioInstance = io;
      currentPort = port;
      setInterval(limparExpiradas, 60 * 1000).unref();
      resolve({ port, server, io });
    };
    // Escuta em "::" (IPv4 + IPv6). Escutar só em 0.0.0.0 no Windows NÃO detecta outro programa
    // já usando a porta via IPv6 — e "localhost" acabaria indo para esse outro programa.
    server.once("error", (err: any) => {
      if (err?.code === "EAFNOSUPPORT" || err?.code === "EADDRNOTAVAIL") {
        server.once("error", reject);
        server.listen(port, "0.0.0.0", pronto); // máquina sem IPv6
      } else reject(err);
    });
    server.listen(port, "::", pronto);
  });
}

export function createSession(atendimentoId: string) {
  // Ao gerar um novo QR, os anteriores do mesmo atendimento deixam de valer.
  for (const [t, s] of sessions) if (s.atendimentoId === atendimentoId) sessions.delete(t);
  const session: Session = { atendimentoId, token: randomUUID(), expiresAt: Date.now() + SESSAO_MS };
  sessions.set(session.token, session);
  return session;
}
