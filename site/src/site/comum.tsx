// Peças comuns da landing page e do manual: release do GitHub, menu e rodapé.
import { useEffect, useState } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";

export const REPO = "qzsousa/sistema-protocolo";
export const LINK_FIXO = `https://github.com/${REPO}/releases/latest/download/Sistema-Protocolo-Setup.exe`;

export type Release = { href: string; versao: string; tamanho: string; data: string | null; notas: string };
const PADRAO: Release = { href: LINK_FIXO, versao: "0.1.0", tamanho: "92 MB", data: null, notas: `https://github.com/${REPO}/releases/latest` };

/** Última release do GitHub. O link fixo funciona mesmo se a API falhar. */
export function useRelease() {
  const [r, setR] = useState<Release>(PADRAO);
  useEffect(() => {
    fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((rel) => {
        const exe = (rel.assets || []).find((a: { name: string }) => /\.exe$/i.test(a.name));
        if (!exe) return;
        setR({
          href: exe.browser_download_url,
          versao: String(rel.tag_name || "").replace(/^v/, ""),
          tamanho: `${Math.round(exe.size / 1e6)} MB`,
          data: new Date(rel.published_at).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }),
          notas: rel.html_url,
        });
      })
      .catch(() => {});
  }, []);
  return r;
}

export function Selo({ r, claro = false }: { r: Release; claro?: boolean }) {
  return (
    <p className={`selo-rel ${claro ? "claro" : ""}`}>
      <i />Versão {r.versao}{r.data && <> · publicada em {r.data}</>} · <a href={r.notas} target="_blank" rel="noopener">o que mudou</a>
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
          <a href={`https://github.com/${REPO}/releases`} target="_blank" rel="noopener">Todas as versões</a>
          <a href={`https://github.com/${REPO}`} target="_blank" rel="noopener">Código no GitHub</a>
          <a href="./design.html">Design do site</a>
        </nav>
      </div>
    </footer>
  );
}
