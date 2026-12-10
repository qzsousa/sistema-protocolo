// Peças visuais compartilhadas entre o site e a página de design system.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { motion, AnimatePresence, animate, useMotionValue, useSpring, useTransform, useInView } from "motion/react";

/* ---------- tokens de movimento ---------- */
export const EASE = [0.2, 0.8, 0.2, 1] as const;          // saída suave: tudo que entra
export const EASE_SOL = [0.16, 1, 0.3, 1] as const;        // longa e macia: o sol
export const DUR = { rapido: 0.18, base: 0.35, lento: 0.7, nascer: 1.8 };
export const MOLA_CRACHA = { type: "spring", stiffness: 140, damping: 8, mass: 0.9 } as const;
export const MOLA_UI = { type: "spring", stiffness: 420, damping: 30 } as const;
export const CASCATA = 0.07;

const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- Nascer do sol (cena do topo) ---------- */
export function Nascer({ altura = 0, cx = 400, className = "" }: { altura?: number; cx?: number; className?: string }) {
  const raios = Array.from({ length: 14 }, (_, i) => (i / 14) * 360);
  return (
    <svg className={className} viewBox="0 0 800 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="ceu" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#06102a" />
          <stop offset=".55" stopColor="#0b2550" />
          <stop offset=".85" stopColor="#16407f" />
          <stop offset="1" stopColor="#3d63a3" />
        </linearGradient>
        <radialGradient id="brilho" cx={cx} cy="340" r="330" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffc247" stopOpacity=".75" />
          <stop offset=".35" stopColor="#ff8a3d" stopOpacity=".28" />
          <stop offset="1" stopColor="#ff8a3d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="disco" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd77a" />
          <stop offset="1" stopColor="#f28c1b" />
        </linearGradient>
      </defs>
      <rect width="800" height="420" fill="url(#ceu)" />
      <motion.rect width="800" height="420" fill="url(#brilho)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 2.4, ease: EASE_SOL }} />
      <motion.g initial={{ opacity: 0, y: 140 - altura }} animate={{ opacity: 1, y: -altura }} transition={{ duration: DUR.nascer, ease: EASE_SOL }}>
        <motion.g animate={{ rotate: 360 }} transition={{ duration: 90, repeat: Infinity, ease: "linear" }} style={{ transformOrigin: `${cx}px 340px` }}>
          {raios.map((r) => (
            <rect key={r} x={cx - 5} y="150" width="10" height="56" rx="5" fill="#f5a524" opacity=".5" transform={`rotate(${r} ${cx} 340)`} />
          ))}
        </motion.g>
        <circle cx={cx} cy="340" r="96" fill="url(#disco)" />
      </motion.g>
      <path d="M0 330 Q170 292 360 318 T800 300 V420 H0Z" fill="#16407f" />
      <path d="M0 358 Q240 326 480 352 T800 344 V420 H0Z" fill="#0e2d61" />
      <rect y="372" width="800" height="5" fill="#ffd27a" opacity=".85" />
      <rect y="377" width="800" height="43" fill="#0b2550" />
    </svg>
  );
}

/* ---------- Crachá de visitante ---------- */
export function Cracha({ nome = "Ana Beatriz Moreira", cpf = "092.275.377-67", setor = "SEGRE", assinado = false, atraso = 0 }:
  { nome?: string; cpf?: string; setor?: string; assinado?: boolean; atraso?: number }) {
  const ini = nome.split(" ").filter(Boolean);
  return (
    <motion.div className="cracha-wrap" style={{ transformOrigin: "50% 0%" }}
      initial={{ rotate: -16, y: -40, opacity: 0 }} animate={{ rotate: 0, y: 0, opacity: 1 }}
      transition={{ ...MOLA_CRACHA, delay: atraso, opacity: { duration: 0.2, delay: atraso } }}
      whileHover={{ rotate: [0, 4, -3, 1.5, 0], transition: { duration: 1.1 } }}>
      <svg className="cordao" viewBox="0 0 120 200" preserveAspectRatio="none" aria-hidden="true"><path d="M8 0 L52 196 M112 0 L68 196" stroke="#16407f" strokeWidth="10" strokeLinecap="round" /><path d="M8 0 L52 196 M112 0 L68 196" stroke="#2d5fb0" strokeWidth="3" strokeDasharray="2 9" /></svg>
      <div className="presilha" />
      <div className="cracha">
        <div className="furo" />
        <div className="cr-topo"><img src="/icon.svg" alt="" /><span>Visitante</span></div>
        <div className="cr-av">{(ini[0]?.[0] ?? "") + (ini[ini.length - 1]?.[0] ?? "")}</div>
        <strong className="cr-nome">{nome}</strong>
        <span className="cr-cpf">{cpf}</span>
        <div className="cr-faixa"><span>LT3</span><span>{setor}</span></div>
        <AnimatePresence>{assinado && <Carimbo key="c" />}</AnimatePresence>
      </div>
    </motion.div>
  );
}

/* ---------- Carimbo "Assinado" ---------- */
export function Carimbo() {
  return (
    <motion.div className="carimbo" initial={{ scale: 2.2, opacity: 0, rotate: -22 }} animate={{ scale: 1, opacity: 1, rotate: -9 }}
      exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 520, damping: 18 }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      Assinado
    </motion.div>
  );
}

/* ---------- QR que se monta ---------- */
export function QR({ tamanho = 168, seed = 11 }: { tamanho?: number; seed?: number }) {
  const N = 21;
  const cells = useMemo(() => {
    const r = rng(seed);
    const out: [number, number][] = [];
    const finder = (x: number, y: number) => {
      for (const [ox, oy] of [[0, 0], [14, 0], [0, 14]]) {
        const dx = x - ox, dy = y - oy;
        if (dx >= 0 && dx < 7 && dy >= 0 && dy < 7) {
          const ring = dx === 0 || dy === 0 || dx === 6 || dy === 6;
          const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          return ring || core ? 1 : 0;
        }
        if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) return 0;
      }
      return -1;
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const f = finder(x, y);
      if (f === 1 || (f === -1 && r() < 0.47)) out.push([x, y]);
    }
    return out;
  }, [seed]);
  return (
    <svg className="qr" width={tamanho} height={tamanho} viewBox={`-1 -1 ${N + 2} ${N + 2}`} role="img" aria-label="QR Code">
      <rect x="-1" y="-1" width={N + 2} height={N + 2} rx="1.4" fill="#fff" />
      {cells.map(([x, y]) => (
        <motion.rect key={x + "-" + y} x={x} y={y} width="1.02" height="1.02" fill="#0b1f3f"
          style={{ transformBox: "fill-box", transformOrigin: "center" }}
          initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.28, ease: EASE, delay: (x + y) * 0.018 }} />
      ))}
    </svg>
  );
}

/* ---------- Assinatura desenhada ---------- */
export function Assinatura({ atraso = 0, duracao = 1.6 }: { atraso?: number; duracao?: number }) {
  return (
    <svg className="assinatura" viewBox="0 0 280 96" aria-label="Assinatura">
      <motion.path d="M12 62 C26 18 46 12 42 52 S58 84 78 44 S102 18 108 56 C112 72 128 30 140 46 S160 74 174 42 C184 24 190 62 204 50 S238 30 262 44"
        fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: duracao, ease: "easeInOut", delay: atraso }} />
      <motion.path d="M24 80 C92 70 184 88 268 72" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, ease: EASE, delay: atraso + duracao }} />
    </svg>
  );
}

/* ---------- Contador ---------- */
export function Contador({ ate, duracao = 1.4 }: { ate: number; duracao?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visivel = useInView(ref, { once: true });
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!visivel) return;
    const c = animate(0, ate, { duration: duracao, ease: EASE, onUpdate: (n) => setV(Math.round(n)) });
    return () => c.stop();
  }, [visivel, ate, duracao]);
  return <span ref={ref} className="num">{v.toLocaleString("pt-BR")}</span>;
}

/* ---------- Moldura de janela com inclinação 3D ---------- */
export function Janela({ src, alt, titulo = "Sistema Protocolo", inclina = true }: { src: string; alt: string; titulo?: string; inclina?: boolean }) {
  const mx = useMotionValue(0), my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [6, -6]), { stiffness: 160, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-8, 8]), { stiffness: 160, damping: 18 });
  return (
    <div className="janela-cena" onPointerMove={(e) => {
      if (!inclina || e.pointerType !== "mouse") return;
      const r = e.currentTarget.getBoundingClientRect();
      mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5);
    }} onPointerLeave={() => { mx.set(0); my.set(0); }}>
      <motion.div className="janela" style={{ rotateX: rx, rotateY: ry }}>
        <div className="janela-barra"><i /><i /><i /><span>{titulo}</span></div>
        <img src={src} alt={alt} loading="lazy" />
      </motion.div>
    </div>
  );
}

export function Celular({ children }: { children: ReactNode }) {
  return <div className="celular"><div className="celular-tela">{children}</div></div>;
}

/* ---------- Botão principal: entrar no sistema ---------- */
const Seta = () => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5" /><path d="M15 12H3" /></svg>;
export function BotaoEntrar({ href = "/app/", detalhe = "Pelo navegador · nada para instalar" }: { href?: string; detalhe?: string }) {
  return (
    <motion.a className="btn-sol" href={href} whileHover={{ y: -3 }} whileTap={{ scale: 0.97, y: 0 }} transition={MOLA_UI}>
      <Seta />
      <span>Entrar no sistema<small>{detalhe}</small></span>
      <i className="btn-brilho" aria-hidden="true" />
    </motion.a>
  );
}

/* ---------- Fluxo: CPF → confirmar → QR → assinar (peça principal) ---------- */
const PASSOS = ["Digite o CPF", "Confirme", "Gere o QR", "Assine"];
const CPF = "092.275.377-67";
export function Fluxo({ auto = true, onPasso }: { auto?: boolean; onPasso?: (n: number) => void }) {
  const [passo, setPasso] = useState(0);
  useEffect(() => { onPasso?.(passo); }, [passo, onPasso]);
  const [digitos, setDigitos] = useState(0);
  useEffect(() => {
    if (passo !== 0) return;
    setDigitos(0);
    const t = setInterval(() => setDigitos((d) => Math.min(d + 1, CPF.length)), 95);
    return () => clearInterval(t);
  }, [passo]);
  useEffect(() => {
    if (!auto) return;
    const ms = [2300, 2600, 2800, 3600][passo];
    const t = setTimeout(() => setPasso((p) => (p + 1) % 4), ms);
    return () => clearTimeout(t);
  }, [passo, auto]);
  return (
    <div className="fluxo">
      <div className="fluxo-palco">
        <AnimatePresence mode="wait">
          {passo === 0 && (
            <motion.div key="cpf" className="fx-cpf" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: DUR.base, ease: EASE }}>
              <label>CPF do visitante</label>
              <div className="fx-input"><span>{CPF.slice(0, digitos)}</span><motion.i animate={{ opacity: [1, 0, 1] }} transition={{ duration: 0.9, repeat: Infinity }} /></div>
              <motion.div className="fx-ok" initial={{ opacity: 0, scale: 0.8 }} animate={digitos === CPF.length ? { opacity: 1, scale: 1 } : {}} transition={MOLA_UI}>Encontrado · 3 visitas</motion.div>
            </motion.div>
          )}
          {passo === 1 && (
            <motion.div key="conf" className="fx-conf" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: DUR.base }}>
              <Cracha />
            </motion.div>
          )}
          {passo === 2 && (
            <motion.div key="qr" className="fx-qr" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, y: -16 }} transition={{ duration: DUR.base, ease: EASE }}>
              <QR tamanho={176} />
              <div className="fx-espera"><motion.i animate={{ scale: [1, 1.6, 1], opacity: [1, 0.4, 1] }} transition={{ duration: 1.2, repeat: Infinity }} />Aguardando assinatura no celular</div>
            </motion.div>
          )}
          {passo === 3 && (
            <motion.div key="ass" className="fx-ass" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.lento, ease: EASE }}>
              <Celular>
                <div className="cel-topo">Assinatura de protocolo</div>
                <div className="cel-dados"><b>Ana Beatriz Moreira</b><span>SEGRE · Protocolo de requerimento</span></div>
                <div className="cel-assina"><Assinatura atraso={0.4} duracao={1.4} /></div>
                <motion.div className="cel-botao" initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ delay: 2.1 }}>Enviar assinatura</motion.div>
              </Celular>
              <motion.div className="fx-carimbo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.4 }}><Carimbo /></motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <ol className="fluxo-passos">
        {PASSOS.map((p, i) => (
          <li key={p} className={i === passo ? "on" : i < passo ? "feito" : ""}>
            <button type="button" onClick={() => setPasso(i)}>{p}</button>
            <span className="trilho">{i === passo && auto && <motion.span className="enche" initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: [2.3, 2.6, 2.8, 3.6][i], ease: "linear" }} />}{i < passo && <span className="enche cheio" />}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
