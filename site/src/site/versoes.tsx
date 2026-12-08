import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion } from "motion/react";
import { Nascer, BotaoSol, EASE, DUR, MOLA_UI } from "../ui";
import { BotaoManual, Nav, Rodape, REPO, githubJson, useRelease } from "./comum";
import "../tokens.css";
import "./site.css";
import "./manual.css";
import "./versoes.css";

type Asset = { name: string; size: number; download_count: number; browser_download_url: string };
type Rel = { id: number; tag_name: string; name: string | null; body: string | null; html_url: string; published_at: string; prerelease: boolean; draft: boolean; assets: Asset[] };
type Estado = { tipo: "carregando" } | { tipo: "erro"; msg: string } | { tipo: "ok"; lista: Rel[] };

const dataLonga = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
function haQuanto(iso: string) {
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  if (dias < 30) return `há ${dias} dias`;
  const meses = Math.floor(dias / 30);
  if (meses < 12) return meses === 1 ? "há 1 mês" : `há ${meses} meses`;
  const anos = Math.floor(meses / 12);
  return anos === 1 ? "há 1 ano" : `há ${anos} anos`;
}
const mb = (b: number) => `${Math.round(b / 1e6)} MB`;
const versao = (tag: string) => tag.replace(/^v/, "");

/* ---------- Markdown simples das notas, montado como elementos React (sem innerHTML) ---------- */
function inline(txt: string, k = 0): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\)|\*[^*]+\*|_[^_]+_)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(txt))) {
    if (m.index > last) out.push(txt.slice(last, m.index));
    const t = m[0];
    const key = `${k}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={key}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) { const rot = t.slice(1, t.indexOf("]")); out.push(<a key={key} href={m[2]} target="_blank" rel="noopener">{rot}</a>); }
    else out.push(<em key={key}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < txt.length) out.push(txt.slice(last));
  return out;
}
function Notas({ texto }: { texto: string }) {
  const blocos: ReactNode[] = [];
  let lista: string[] = [];
  let par: string[] = [];
  const fecharLista = () => { if (lista.length) { const l = lista; blocos.push(<ul key={`l${blocos.length}`}>{l.map((x, i) => <li key={i}>{inline(x, i)}</li>)}</ul>); lista = []; } };
  const fecharPar = () => { if (par.length) { blocos.push(<p key={`p${blocos.length}`}>{inline(par.join(" "))}</p>); par = []; } };
  for (const bruta of texto.replace(/\r/g, "").split("\n")) {
    const l = bruta.trim();
    if (!l) { fecharLista(); fecharPar(); continue; }
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) { fecharLista(); fecharPar(); blocos.push(<h4 key={`h${blocos.length}`}>{inline(h[1])}</h4>); continue; }
    const li = l.match(/^[-*+]\s+(.*)$/) || l.match(/^\d+[.)]\s+(.*)$/);
    if (li) { fecharPar(); lista.push(li[1]); continue; }
    fecharLista(); par.push(l);
  }
  fecharLista(); fecharPar();
  return <div className="notas">{blocos}</div>;
}

/* ---------- uma versão na linha do tempo ---------- */
function Versao({ rel, atual, i }: { rel: Rel; atual: boolean; i: number }) {
  const exe = rel.assets.find((a) => /\.exe$/i.test(a.name));
  return (
    <motion.li id={rel.tag_name} className={`rel ${atual ? "atual" : ""}`} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: DUR.lento, ease: EASE, delay: Math.min(i, 4) * 0.06 }}>
      <div className="rel-trilho" aria-hidden="true">
        {atual ? (
          <motion.svg className="rel-sol" viewBox="0 0 48 48" initial={{ rotate: -40, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ ...MOLA_UI, delay: 0.3 }}>
            {Array.from({ length: 8 }, (_, k) => <rect key={k} x="22.5" y="1" width="3" height="8" rx="1.5" fill="#f5a524" transform={`rotate(${k * 45} 24 24)`} />)}
            <circle cx="24" cy="24" r="11" fill="#f5a524" />
          </motion.svg>
        ) : <span className="rel-ponto" />}
      </div>
      <article className="rel-card">
        <header className="rel-cab">
          <div className="rel-tit">
            <h2>Versão {versao(rel.tag_name)}</h2>
            {atual && <span className="selo-v atual">Mais recente</span>}
            {rel.prerelease && <span className="selo-v pre">Pré-lançamento</span>}
          </div>
          <p className="rel-data"><time dateTime={rel.published_at}>{dataLonga(rel.published_at)}</time> · {haQuanto(rel.published_at)}</p>
          {rel.name && rel.name !== rel.tag_name && !rel.name.includes(versao(rel.tag_name)) && <p className="rel-nome">{rel.name}</p>}
        </header>
        {rel.body?.trim() ? <Notas texto={rel.body} /> : <p className="notas vazio">Esta versão não tem notas.</p>}
        <footer className="rel-pe">
          {exe ? (
            atual ? <BotaoSol href={exe.browser_download_url} versao={versao(rel.tag_name)} tamanho={mb(exe.size)} />
              : <a className="btn-antiga" href={exe.browser_download_url}>Baixar a versão {versao(rel.tag_name)}<small>{mb(exe.size)}</small></a>
          ) : <span className="rel-sem">Sem instalador anexado</span>}
          <a className="rel-gh" href={rel.html_url} target="_blank" rel="noopener">Ver no GitHub</a>
        </footer>
      </article>
    </motion.li>
  );
}

function Carregando() {
  return (
    <ol className="linha" aria-busy="true" aria-label="Carregando versões">
      {[0, 1].map((i) => (
        <li key={i} className="rel"><div className="rel-trilho"><span className="rel-ponto" /></div>
          <div className="rel-card esqueleto"><i style={{ width: "40%" }} /><i style={{ width: "25%" }} /><i /><i style={{ width: "85%" }} /><i style={{ width: "60%" }} /></div>
        </li>
      ))}
    </ol>
  );
}

function App() {
  const r = useRelease();
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  useEffect(() => {
    githubJson<Rel[]>("releases?per_page=100")
      .then((lista) => setEstado({ tipo: "ok", lista: lista.filter((x) => !x.draft) }))
      .catch((e) => setEstado({ tipo: "erro", msg: e === 403 || e === 429 ? "O GitHub limitou as consultas desta rede por alguns minutos." : typeof e === "number" ? `O GitHub respondeu com erro ${e}.` : "Não foi possível falar com o GitHub agora." }));
  }, []);
  useEffect(() => {
    if (estado.tipo !== "ok" || !location.hash) return;
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  }, [estado.tipo]);

  const lista = estado.tipo === "ok" ? estado.lista : [];
  const atualId = lista.find((x) => !x.prerelease)?.id ?? lista[0]?.id;

  return (
    <MotionConfig reducedMotion="user">
      <a className="pular" href="#lista">Pular para as versões</a>
      <Nav r={r} inicio="./index.html" links={[["./index.html", "Início"], ["./manual.html", "Manual"], ["./versoes.html", "Versões"]]} />
      <header className="m-topo">
        <div className="m-topo-cena"><Nascer cx={680} altura={-30} /></div>
        <div className="m-topo-inner">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: 0.2 }}>
            <a className="m-voltar" href="./index.html">← Voltar para o início</a>
            <h1>Versões</h1>
            <p className="m-lead">Tudo o que já foi publicado do Sistema Protocolo, da versão mais nova para a mais antiga. Para atualizar, baixe a mais recente e instale por cima: os atendimentos continuam.</p>
            <div className="v-cta"><BotaoSol href={r.href} versao={r.versao} tamanho={r.tamanho} /><BotaoManual /></div>
          </motion.div>
        </div>
      </header>

      <main className="v-corpo" id="lista">
        {estado.tipo === "ok" && (
          <motion.div className="v-resumo" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <span><b>{lista.length}</b> {lista.length === 1 ? "versão publicada" : "versões publicadas"}</span>
            <a href="./manual.html#atualizar">Como atualizar</a>
          </motion.div>
        )}
        {estado.tipo === "carregando" && <Carregando />}
        {estado.tipo === "erro" && (
          <div className="aviso atencao">
            <strong>Não deu para carregar a lista</strong>
            <div><p>{estado.msg} A versão mais recente continua disponível pelo botão acima, e a lista completa está no <a href={`https://github.com/${REPO}/releases`} target="_blank" rel="noopener">GitHub do projeto</a>.</p></div>
          </div>
        )}
        {estado.tipo === "ok" && lista.length === 0 && <div className="aviso info"><strong>Nenhuma versão publicada ainda</strong><div>Quando a primeira versão sair, ela aparece aqui.</div></div>}
        {lista.length > 0 && (
          <ol className="linha">
            {lista.map((rel, i) => <Versao key={rel.id} rel={rel} atual={rel.id === atualId} i={i} />)}
          </ol>
        )}
      </main>
      <Rodape />
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
