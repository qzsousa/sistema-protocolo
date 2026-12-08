// Peças comuns da landing page e do manual: release do GitHub, menu e rodapé.
import { useEffect, useState } from "react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { MOLA_UI } from "../ui";

export const REPO = "qzsousa/sistema-protocolo";
export const LINK_FIXO = `https://github.com/${REPO}/releases/latest/download/Sistema-Protocolo-Setup.exe`;

export type Release = { href: string; versao: string; tamanho: string; data: string | null; notas: string };
const PADRAO: Release = { href: LINK_FIXO, versao: "0.1.0", tamanho: "92 MB", data: null, notas: "./versoes.html" };

/** Lê a API do GitHub guardando a resposta por 10 minutos na aba (o limite sem login é de 60 consultas por hora). */
export async function githubJson<T>(caminho: string): Promise<T> {
  const chave = `gh:${caminho}`;
  try {
    const c = JSON.parse(sessionStorage.getItem(chave) || "null");
    if (c && Date.now() - c.t < 10 * 60 * 1000) return c.d as T;
  } catch { /* storage indisponível */ }
  const res = await fetch(`https://api.github.com/repos/${REPO}/${caminho}`, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) throw res.status;
  const d = await res.json();
  try { sessionStorage.setItem(chave, JSON.stringify({ t: Date.now(), d })); } catch { /* cheio ou bloqueado */ }
  return d as T;
}

/** Última release do GitHub. O link fixo funciona mesmo se a API falhar. */
export function useRelease() {
  const [r, setR] = useState<Release>(PADRAO);
  useEffect(() => {
    githubJson<any>("releases/latest")
      .then((rel) => {
        const exe = (rel.assets || []).find((a: { name: string }) => /\.exe$/i.test(a.name));
        if (!exe) return;
        setR({
          href: exe.browser_download_url,
          versao: String(rel.tag_name || "").replace(/^v/, ""),
          tamanho: `${Math.round(exe.size / 1e6)} MB`,
          data: new Date(rel.published_at).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }),
          notas: `./versoes.html#${rel.tag_name}`,
        });
      })
      .catch(() => {});
  }, []);
  return r;
}

export function Selo({ r, claro = false }: { r: Release; claro?: boolean }) {
  return (
    <p className={`selo-rel ${claro ? "claro" : ""}`}>
      <i />Versão {r.versao}{r.data && <> · publicada em {r.data}</>} · <a href={r.notas}>o que mudou</a>
    </p>
  );
}

export function Nav({ r, links, inicio = "#topo" }: { r: Release; links: [string, string][]; inicio?: string }) {
  const { scrollY } = useScroll();
  const [solida, setSolida] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setSolida(y > 40));
  return (
    <header className={`nav ${solida ? "solida" : ""}`}>
      <div className="nav-inner">
        <a className="nav-marca" href={inicio}><img src="./img/icon.svg" alt="" /><span>Sistema Protocolo<small>URE Leste 3</small></span></a>
        <nav aria-label="Seções">{links.map(([href, t]) => <a key={href} href={href}>{t}</a>)}</nav>
        <a className="nav-baixar" href={r.href}>Baixar</a>
      </div>
    </header>
  );
}

export function Rodape() {
  return (
    <footer className="rodape">
      <div className="inner">
        <div className="rod-marca"><img src="./img/icon.svg" alt="" /><span>Sistema Protocolo<small>Unidade Regional de Ensino Leste 3</small></span></div>
        <nav aria-label="Links">
          <a href="./index.html">Início</a>
          <a href="./manual.html">Manual de instalação</a>
          <a href="./versoes.html">Versões</a>
          <a href={`https://github.com/${REPO}`} target="_blank" rel="noopener">Código no GitHub</a>
          <a href="./design.html">Design do site</a>
        </nav>
      </div>
    </footer>
  );
}

/** Botão secundário ao lado do "Baixar para Windows". */
export function BotaoManual({ claro = false }: { claro?: boolean }) {
  return (
    <motion.a className={`btn-manual ${claro ? "claro" : ""}`} href="./manual.html" whileHover={{ y: -3 }} whileTap={{ scale: 0.97, y: 0 }} transition={MOLA_UI}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" /><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" /></svg>
      <span>Manual de instalação<small>Passo a passo e problemas</small></span>
    </motion.a>
  );
}
