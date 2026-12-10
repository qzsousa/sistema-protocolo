import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { SETORES, normalizarSetor } from "../comum/setores";
import { linkAssinatura, type Sessao } from "./dados";

export const MOLA = { type: "spring", stiffness: 420, damping: 32, mass: 0.8 } as const;

// ---------- Ícones (SVG inline, sem dependência) ----------

const PATHS: Record<string, string> = {
  doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6",
  download: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2",
  print: "M7 9V4h10v5M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v6H7z",
  wifi: "M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  x: "M6 6l12 12M18 6 6 18",
  inbox: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z",
  clip: "M21 11.5 12.5 20a5 5 0 0 1-7-7L14 4.5a3.3 3.3 0 0 1 4.7 4.7L10 17.9a1.7 1.7 0 0 1-2.4-2.4L15.5 7.6",
  check: "M5 12.5 10 17 19 7",
  copy: "M9 9h10v10H9zM5 15V5h10",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  chart: "M4 20h16M7 16V10M12 16V5M17 16v-4",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10",
  repeat: "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8",
  eraser: "M20 20H9L4 15a1.5 1.5 0 0 1 0-2L13 4a1.5 1.5 0 0 1 2 0l5 5a1.5 1.5 0 0 1 0 2l-8 8",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0",
  cloud: "M7 18.5a4.5 4.5 0 0 1-.8-8.93A6 6 0 0 1 17.7 8.6 4.5 4.5 0 0 1 17 18.5z",
  logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14.5a6 6 0 0 1 4 6.5",
  plus: "M12 5v14M5 12h14",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"
};

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function Num({ valor }: { valor: number }) {
  // Design system: o número aparece pronto, sem contagem animada.
  return <>{valor.toLocaleString("pt-BR")}</>;
}

// ---------- Toasts ----------

type Toast = { id: number; msg: string; kind: "ok" | "erro" | "info"; dur: number; saindo?: boolean };

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = ++seq.current;
    const dur = kind === "erro" ? 6000 : 3800;
    setToasts((t) => [...t.slice(-3), { id, msg, kind, dur }]);
    setTimeout(() => setToasts((t) => t.map((x) => (x.id === id ? { ...x, saindo: true } : x))), dur);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), dur + 250);
  }, []);
  return { toasts, toast };
}

export function Toasts({ items }: { items: Toast[] }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {items.filter((t) => !t.saindo).map((t) => (
          <motion.div key={t.id} layout className={`toast m ${t.kind}`}
            initial={{ opacity: 0, y: 24, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, transition: { duration: 0.2 } }} transition={MOLA}>
            <span className="toast-ico"><Icon name={t.kind === "erro" ? "x" : t.kind === "ok" ? "check" : "bell"} size={16} /></span>
            <span>{t.msg}</span>
            <i className="toast-bar" style={{ animationDuration: `${t.dur}ms` }} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ---------- Modal com animação de entrada e saída ----------

const pilha: number[] = [];
let seqModal = 0;

export function Modal({ onClose, children, largura = 560, className = "" }: {
  onClose: () => void; children: (fechar: () => void) => React.ReactNode; largura?: number; className?: string;
}) {
  const [saindo, setSaindo] = useState(false);
  const idRef = useRef(++seqModal);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const fechando = useRef(false);
  // Estável entre renderizações: evita reiniciar timers e reordenar a pilha de modais.
  const fechar = useCallback(() => {
    if (fechando.current) return;
    fechando.current = true;
    setSaindo(true);
    setTimeout(() => onCloseRef.current(), 180);
  }, []);
  const reduz = useReducedMotion();
  const caixaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Foco vai para a janela: o teclado não continua digitando no campo do fundo
    // (e o Esc da busca, que não propaga, não impede de fechar).
    const caixa = caixaRef.current;
    if (caixa && !caixa.contains(document.activeElement)) caixa.focus({ preventScroll: true });
    const id = idRef.current;
    pilha.push(id);
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape" && pilha[pilha.length - 1] === id) { e.stopPropagation(); fechar(); }
    };
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); pilha.splice(pilha.indexOf(id), 1); };
  }, [fechar]);

  return (
    <motion.div className="modal-backdrop m" onMouseDown={fechar}
      initial={{ opacity: 0 }} animate={{ opacity: saindo ? 0 : 1 }} transition={{ duration: saindo ? 0.16 : 0.2 }}>
      <motion.div ref={caixaRef} tabIndex={-1} className={`modal m ${className}`} style={{ width: `min(${largura}px, 100%)` }} role="dialog" aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        initial={reduz ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.94 }}
        animate={saindo ? { opacity: 0, y: reduz ? 0 : 12, scale: reduz ? 1 : 0.97, transition: { duration: 0.16 } } : { opacity: 1, y: 0, scale: 1 }}
        transition={MOLA}>
        <button className="modal-close icon-btn" onClick={fechar} aria-label="Fechar"><Icon name="x" /></button>
        {children(fechar)}
      </motion.div>
    </motion.div>
  );
}

export function Confirmar({ titulo, texto, acao, perigo, onConfirm, onClose }: {
  titulo: string; texto: string; acao: string; perigo?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal onClose={onClose} largura={420} className="confirm">
      {(fechar) => (
        <>
          <div className={`confirm-ico ${perigo ? "danger" : ""}`}><Icon name={perigo ? "trash" : "check"} size={22} /></div>
          <h2>{titulo}</h2>
          <p className="muted">{texto}</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={fechar}>Cancelar</button>
            <button className={`btn ${perigo ? "danger" : "primary"}`} autoFocus onClick={() => { onConfirm(); fechar(); }}>{acao}</button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ---------- Seletor de setor: digitar filtra, clicar ou Enter seleciona ----------

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

export function SetorPicker({ id, value, invalid, frequentes, onChange, inputRef }: {
  id?: string; value: string; invalid?: boolean; frequentes?: string[];
  onChange: (v: string) => void; inputRef?: React.Ref<HTMLInputElement>;
}) {
  const selecionado = normalizarSetor(value);
  const filtrados = useMemo(() => {
    const t = semAcento(value.trim());
    if (!t || selecionado) return SETORES;
    const inicio = SETORES.filter((s) => semAcento(s).startsWith(t));
    const meio = SETORES.filter((s) => !semAcento(s).startsWith(t) && semAcento(s).includes(t));
    return [...inicio, ...meio];
  }, [value, selecionado]);
  const top = new Set(frequentes ?? []);

  return (
    <div className="setor-picker">
      <div className="input-icon">
        <Icon name="search" size={16} />
        <input
          id={id}
          ref={inputRef}
          className={invalid ? "invalid" : selecionado ? "valid" : ""}
          placeholder="Digite ou escolha abaixo (ex.: SEFIN)"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !selecionado) {
              e.preventDefault();
              if (filtrados.length) onChange(filtrados[0]);
            }
          }}
        />
        {selecionado && <span className="input-ok"><Icon name="check" size={16} /></span>}
      </div>
      <div className="chips" role="listbox" aria-label="Setores">
        {filtrados.length === 0 && <span className="chips-empty">Nenhum setor encontrado</span>}
        {filtrados.map((s, i) => (
          <button
            type="button"
            key={s}
            role="option"
            aria-selected={s === selecionado}
            style={{ animationDelay: `${i * 18}ms` }}
            className={`chip ${s === selecionado ? "on" : ""} ${!selecionado && value && i === 0 ? "hint" : ""}`}
            onClick={() => onChange(s === selecionado ? "" : s)}
            title={top.has(s) ? "Setor mais procurado" : undefined}
          >
            {top.has(s) && s !== selecionado && <i className="dot" />}
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Painel de QR com contagem regressiva ----------

export function QrPanel({ titulo, sessao, assinado, onRenovar, onFechar, onNovo, grande }: {
  titulo?: string; sessao: Sessao; assinado: boolean; grande?: boolean;
  onRenovar: () => void; onFechar?: () => void; onNovo?: () => void;
}) {
  const link = linkAssinatura(sessao);
  const [qr, setQr] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const [copiado, setCopiado] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, []);

  useEffect(() => {
    let vivo = true;
    QRCode.toDataURL(link, { margin: 1, width: 520, errorCorrectionLevel: "M" }).then((d) => vivo && setQr(d));
    return () => { vivo = false; };
  }, [link]);

  const total = 5 * 60 * 1000;
  const restante = Math.max(0, sessao.expiraEm - agora);
  const expirado = restante === 0;

  useEffect(() => {
    if (assinado || expirado) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [assinado, expirado]);

  const mm = String(Math.floor(restante / 60000)).padStart(2, "0");
  const ss = String(Math.floor((restante % 60000) / 1000)).padStart(2, "0");
  const pct = Math.min(1, restante / total);

  return (
    <div ref={ref} className={`qr-panel ${grande ? "big" : ""} ${assinado ? "done" : expirado ? "expired" : "waiting"}`}>
      {onFechar && <button className="icon-btn qr-close" onClick={onFechar} title="Fechar"><Icon name="x" /></button>}
      <div className="qr-img">
        <AnimatePresence mode="wait">
          {assinado ? (
            <motion.div key="ok" className="qr-ok" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
              <Explosao />
              <svg viewBox="0 0 52 52" className="check-m" aria-hidden="true">
                <motion.circle cx="26" cy="26" r="24" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.55, ease: "easeOut" }} />
                <motion.path d="M15 27l7 7 15-16" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.45, ease: "easeOut" }} />
              </svg>
            </motion.div>
          ) : qr ? (
            <motion.img key={qr} src={qr} alt="QR Code" initial={{ opacity: 0, scale: 0.9, filter: "blur(6px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.35 }} />
          ) : null}
        </AnimatePresence>
        {!assinado && !expirado && <span className="scan-line" />}
        {expirado && !assinado && (
          <div className="qr-overlay"><button className="btn primary" onClick={onRenovar}><Icon name="refresh" />Gerar novo QR</button></div>
        )}
      </div>
      <div className="qr-meta">
        {titulo && <strong className="qr-title">{titulo}</strong>}
        {assinado ? (
          <>
            <span className="qr-status ok">Assinatura recebida com sucesso!</span>
            {onNovo && <button className="btn primary sm" onClick={onNovo}><Icon name="user" size={16} />Próximo visitante</button>}
          </>
        ) : expirado ? (
          <span className="qr-status warn">QR expirado.</span>
        ) : (
          <>
            <span className="qr-status">
              <span className="pulse-dot" />Aguardando assinatura no celular
            </span>
            <div className="timer">
              <div className="timer-bar"><i style={{ transform: `scaleX(${pct})` }} className={pct < 0.2 ? "low" : ""} /></div>
              <span><Icon name="clock" size={14} />{mm}:{ss}</span>
            </div>
          </>
        )}
        {!assinado && (
          <button className="link" onClick={() => {
            navigator.clipboard?.writeText(link).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); });
          }} title={link}>
            <Icon name={copiado ? "check" : "copy"} />{copiado ? "Link copiado" : "Copiar link"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Pequena explosão de partículas ao receber a assinatura. */
function Explosao() {
  const reduz = useReducedMotion();
  if (reduz) return null;
  return (
    <div className="explosao" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => {
        const ang = (i / 14) * Math.PI * 2;
        const dist = 70 + (i % 3) * 18;
        return (
          <motion.i key={i} style={{ background: i % 3 === 0 ? "var(--accent)" : i % 3 === 1 ? "var(--ok)" : "#f2b705" }}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
            animate={{ x: Math.cos(ang) * dist, y: Math.sin(ang) * dist, scale: 0, opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.2, 0.7, 0.3, 1], delay: 0.15 }} />
        );
      })}
    </div>
  );
}
