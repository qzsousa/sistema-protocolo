/**
 * Tela do celular: o visitante confere os dados e assina. Abre pelo QR code
 * (/assinar/?t=TOKEN) e fala direto com a API pela internet, sem login.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { recortarCanvas } from "../comum/recorte";
import "./styles.css";

const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(/\/+$/, "");
const token = new URLSearchParams(location.search).get("t") ?? "";
const TINTA = "#111827";
const MOLA = { type: "spring", stiffness: 380, damping: 30 } as const;

type Dados = { nome: string; cpf: string; telefone: string; setor: string | null; motivo: string | null };
type Fase =
  | { tipo: "carregando" }
  | { tipo: "erro"; msg: string; dica: string }
  | { tipo: "assinar"; dados: Dados; expiraEm: number }
  | { tipo: "pronto" };

const ERRO_CONEXAO = { msg: "Sem conexão com o servidor.", dica: "Verifique a internet do celular (4G ou Wi-Fi) e tente de novo." };

function App() {
  const [fase, setFase] = useState<Fase>({ tipo: "carregando" });

  const carregar = useCallback(async () => {
    if (!token) { setFase({ tipo: "erro", msg: "Link inválido.", dica: "Escaneie o QR code de novo." }); return; }
    setFase({ tipo: "carregando" });
    try {
      const res = await fetch(`${API_URL}/v1/assinar/${encodeURIComponent(token)}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFase({ tipo: "erro", msg: j.error || "Link inválido ou expirado.", dica: res.status === 409 ? "Pode devolver o aparelho." : "Peça um novo QR code na recepção." });
        return;
      }
      setFase({ tipo: "assinar", dados: j.atendimento, expiraEm: Date.parse(j.expiraEm) });
    } catch {
      setFase({ tipo: "erro", ...ERRO_CONEXAO });
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  return (
    <>
      <header>
        <motion.img className="mark" src="/icon.svg" alt="" initial={{ rotate: -14, scale: 0.7 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 14 }} />
        <div>
          <h1>Assinatura de protocolo</h1>
          {fase.tipo === "assinar" ? <Relogio expiraEm={fase.expiraEm} onFim={() => setFase({ tipo: "erro", msg: "Este QR code expirou.", dica: "Peça um novo QR code na recepção." })} />
            : <p>{fase.tipo === "pronto" ? "Concluído" : fase.tipo === "erro" ? fase.dica : "Carregando…"}</p>}
        </div>
      </header>
      <div className="wrap">
        <AnimatePresence mode="wait">
          {fase.tipo === "carregando" && (
            <motion.section key="c" className="card" exit={{ opacity: 0 }}>
              <h2>Dados do atendimento</h2>
              <div className="dados"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
            </motion.section>
          )}
          {fase.tipo === "erro" && (
            <motion.section key="e" className="card erro-card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={MOLA}>
              <div className="erro-ico">!</div>
              <h2>{fase.msg}</h2>
              <p>{fase.dica}</p>
              {fase.msg === ERRO_CONEXAO.msg && <button className="btn primary" onClick={() => void carregar()}>Tentar de novo</button>}
            </motion.section>
          )}
          {fase.tipo === "assinar" && (
            <motion.div key="a" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -10 }}>
              <CartaoDados dados={fase.dados} />
              <Assinatura onEnviado={() => setFase({ tipo: "pronto" })}
                onErroSessao={(msg, dica) => setFase({ tipo: "erro", msg, dica })} />
            </motion.div>
          )}
          {fase.tipo === "pronto" && <Pronto key="p" />}
        </AnimatePresence>
      </div>
    </>
  );
}

function Relogio({ expiraEm, onFim }: { expiraEm: number; onFim: () => void }) {
  const [agora, setAgora] = useState(Date.now());
  const restante = Math.max(0, expiraEm - agora);
  useEffect(() => {
    if (restante === 0) { onFim(); return; }
    const t = setTimeout(() => setAgora(Date.now()), 1000);
    return () => clearTimeout(t);
  }, [agora]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = Math.floor(restante / 60000), s = Math.floor((restante % 60000) / 1000);
  return <p className={restante < 60000 ? "pouco" : ""}>Confira os dados e assine · expira em {m}:{String(s).padStart(2, "0")}</p>;
}

function CartaoDados({ dados }: { dados: Dados }) {
  const linhas: [string, string | null, boolean?][] = [
    ["Nome", dados.nome], ["CPF", dados.cpf], ["Telefone", dados.telefone], ["Setor a visitar", dados.setor, true], ["Motivo da visita", dados.motivo]
  ];
  return (
    <motion.section className="card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={MOLA}>
      <h2>Dados do atendimento</h2>
      <dl className="dados">
        {linhas.map(([rot, val, tag], i) => (
          <motion.div key={rot} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...MOLA, delay: 0.08 + i * 0.05 }}>
            <dt>{rot}</dt><dd className={tag ? "tag" : ""}>{val || "—"}</dd>
          </motion.div>
        ))}
      </dl>
    </motion.section>
  );
}

function Assinatura({ onEnviado, onErroSessao }: { onEnviado: () => void; onErroSessao: (msg: string, dica: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [temTraco, setTemTraco] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState("");
  const tracoRef = useRef(false);

  // Desenho: pressão real em canetas, eventos agrupados para traço suave, redimensiona sem perder o traço.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    let ultimo: { x: number; y: number; w: number } | null = null;

    const ajustar = () => {
      const r = canvas.getBoundingClientRect();
      const copia = tracoRef.current ? canvas.toDataURL() : null;
      canvas.width = Math.round(r.width * devicePixelRatio);
      canvas.height = Math.round(r.height * devicePixelRatio);
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = TINTA; ctx.fillStyle = TINTA;
      if (copia) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, r.width, r.height); img.src = copia; }
    };
    ajustar();
    let t: number | undefined;
    const aoRedimensionar = () => { clearTimeout(t); t = window.setTimeout(ajustar, 120); };
    window.addEventListener("resize", aoRedimensionar);

    const ponto = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const p = e.pointerType === "pen" && e.pressure ? e.pressure : 0.5;
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: 1.4 + p * 2 };
    };
    const baixo = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      ultimo = ponto(e);
      ctx.beginPath(); ctx.arc(ultimo.x, ultimo.y, ultimo.w / 2, 0, Math.PI * 2); ctx.fill();
      if (!tracoRef.current) { tracoRef.current = true; setTemTraco(true); }
    };
    const move = (e: PointerEvent) => {
      if (!ultimo) return;
      const evs = e.getCoalescedEvents?.() ?? [];
      for (const ev of evs.length ? evs : [e]) {
        const p = ponto(ev);
        ctx.lineWidth = (ultimo.w + p.w) / 2;
        ctx.beginPath(); ctx.moveTo(ultimo.x, ultimo.y);
        ctx.quadraticCurveTo(ultimo.x, ultimo.y, (ultimo.x + p.x) / 2, (ultimo.y + p.y) / 2);
        ctx.lineTo(p.x, p.y); ctx.stroke();
        ultimo = p;
      }
    };
    const fim = () => { ultimo = null; };
    canvas.addEventListener("pointerdown", baixo);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", fim);
    canvas.addEventListener("pointercancel", fim);
    return () => {
      window.removeEventListener("resize", aoRedimensionar);
      canvas.removeEventListener("pointerdown", baixo);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", fim);
      canvas.removeEventListener("pointercancel", fim);
    };
  }, []);

  const limpar = () => {
    const c = canvasRef.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    tracoRef.current = false;
    setTemTraco(false);
    setMsg("");
  };

  const enviar = async () => {
    if (!temTraco || enviando) return;
    setEnviando(true); setMsg("");
    try {
      const png = await new Promise<Blob>((ok, falha) =>
        recortarCanvas(canvasRef.current!).toBlob((b) => (b ? ok(b) : falha(new Error("png"))), "image/png"));
      const res = await fetch(`${API_URL}/v1/assinar/${encodeURIComponent(token)}`, {
        method: "POST", headers: { "content-type": "image/png" }, body: png
      });
      if (res.ok) { onEnviado(); return; }
      const j = await res.json().catch(() => ({}));
      if (res.status === 404 || res.status === 409) {
        onErroSessao(j.error || "Link inválido ou expirado.", res.status === 409 ? "Pode devolver o aparelho." : "Peça um novo QR code na recepção.");
        return;
      }
      setMsg(j.error || "Erro ao enviar. Tente novamente.");
    } catch {
      setMsg("Sem conexão. Verifique a internet do celular e tente novamente.");
    }
    setEnviando(false);
  };

  return (
    <motion.section className="card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...MOLA, delay: 0.12 }}>
      <div className="sig-head">
        <h2>Assine aqui</h2>
        <button className="btn-text" type="button" onClick={limpar} disabled={!temTraco || enviando}>Limpar</button>
      </div>
      <div className="sig-wrap">
        <canvas ref={canvasRef} aria-label="Área de assinatura" />
        <AnimatePresence>{!temTraco && (
          <motion.span className="sig-hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.9 }}>
            <motion.span className="sig-dedo" animate={{ x: [-30, 30, -30] }} transition={{ repeat: Infinity, duration: 2.6, ease: "easeInOut" }}>✍️</motion.span>
            Use o dedo para assinar
          </motion.span>
        )}</AnimatePresence>
        <div className="sig-line" />
      </div>
      <motion.button className="btn primary" type="button" disabled={!temTraco || enviando} onClick={() => void enviar()}
        whileTap={{ scale: 0.97 }} animate={{ opacity: temTraco ? 1 : 0.45 }}>
        {enviando ? <span className="spinner" /> : null}{enviando ? "Enviando…" : "Enviar assinatura"}
      </motion.button>
      <div className="msg" role="status">{msg}</div>
    </motion.section>
  );
}

function Pronto() {
  return (
    <motion.section className="card done" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}>
      <div className="ok-ico">
        <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <motion.path d="M5 12.5 10 17 19 7" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.25 }} />
        </svg>
        {Array.from({ length: 12 }, (_, i) => {
          const ang = (i / 12) * Math.PI * 2;
          return (
            <motion.i key={i} className="faisca" style={{ background: i % 2 ? "var(--ok)" : "var(--sun)" }}
              initial={{ x: 0, y: 0, scale: 0.5, opacity: 1 }} animate={{ x: Math.cos(ang) * 64, y: Math.sin(ang) * 64, scale: 0, opacity: 0 }}
              transition={{ duration: 0.8, delay: 0.2, ease: [0.2, 0.7, 0.3, 1] }} />
          );
        })}
      </div>
      <h2>Assinatura enviada</h2>
      <p>Obrigado! Pode devolver o aparelho.</p>
    </motion.section>
  );
}

createRoot(document.getElementById("root")!).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>);
