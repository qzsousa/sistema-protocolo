// Peças comuns da landing page e do manual: menu, rodapé, selo e botão do manual.
import { useState } from "react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { MOLA_UI } from "./ui";

export const REPO = "qzsousa/sistema-protocolo";
export const APP = "/app/";

/** Selo abaixo dos botões: o que a pessoa precisa para usar. */
export function Selo({ claro = false }: { claro?: boolean }) {
  return (
    <p className={`selo-rel ${claro ? "claro" : ""}`}>
      <i />Funciona no Chrome e no Edge · celular com internet para assinar · <a href="/manual/">como começar</a>
    </p>
  );
}

export function Nav({ links, inicio = "#topo" }: { links: [string, string][]; inicio?: string }) {
  const { scrollY } = useScroll();
  const [solida, setSolida] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setSolida(y > 40));
  return (
    <header className={`nav ${solida ? "solida" : ""}`}>
      <div className="nav-inner">
        <a className="nav-marca" href={inicio}><img src="/icon.svg" alt="" /><span>Sistema Protocolo<small>URE Leste 3</small></span></a>
        <nav aria-label="Seções">{links.map(([href, t]) => <a key={href} href={href}>{t}</a>)}</nav>
        <a className="nav-baixar" href={APP}>Entrar</a>
      </div>
    </header>
  );
}

export function Rodape() {
  return (
    <footer className="rodape">
      <div className="inner">
        <div className="rod-marca"><img src="/icon.svg" alt="" /><span>Sistema Protocolo<small>Unidade Regional de Ensino Leste 3</small></span></div>
        <nav aria-label="Links">
          <a href="/">Início</a>
          <a href={APP}>Entrar no sistema</a>
          <a href="/manual/">Manual</a>
          <a href={`https://github.com/${REPO}/releases`} target="_blank" rel="noopener">Novidades</a>
          <a href={`https://github.com/${REPO}`} target="_blank" rel="noopener">Código no GitHub</a>
        </nav>
      </div>
    </footer>
  );
}

/** Botão secundário ao lado do "Entrar no sistema". */
export function BotaoManual({ claro = false }: { claro?: boolean }) {
  return (
    <motion.a className={`btn-manual ${claro ? "claro" : ""}`} href="/manual/" whileHover={{ y: -3 }} whileTap={{ scale: 0.97, y: 0 }} transition={MOLA_UI}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" /></svg>
      <span>Manual de uso<small>Primeiro acesso e problemas</small></span>
    </motion.a>
  );
}
