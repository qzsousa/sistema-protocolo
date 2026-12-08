import { StrictMode, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { Nascer, Cracha, Janela, Celular, BotaoSol, Fluxo, EASE, DUR, CASCATA, MOLA_CRACHA, MOLA_UI } from "../ui";
import "../tokens.css";
import "./site.css";

const REPO = "qzsousa/sistema-protocolo";
const LINK_FIXO = `https://github.com/${REPO}/releases/latest/download/Sistema-Protocolo-Setup.exe`;

/* ---------- última release do GitHub (o link fixo funciona mesmo sem a API) ---------- */
type Release = { href: string; versao: string; tamanho: string; data: string | null; notas: string };
const PADRAO: Release = { href: LINK_FIXO, versao: "0.1.0", tamanho: "92 MB", data: null, notas: `https://github.com/${REPO}/releases/latest` };
function useRelease() {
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

function Selo({ r, claro = false }: { r: Release; claro?: boolean }) {
  return (
    <p className={`selo-rel ${claro ? "claro" : ""}`}>
      <i />Versão {r.versao}{r.data && <> · publicada em {r.data}</>} · <a href={r.notas} target="_blank" rel="noopener">o que mudou</a>
    </p>
  );
}

const Surge = ({ children, atraso = 0, className = "", as = "div" }: { children: ReactNode; atraso?: number; className?: string; as?: "div" | "li" }) => {
  const M = as === "li" ? motion.li : motion.div;
  return <M className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: DUR.lento, ease: EASE, delay: atraso }}>{children}</M>;
};

/* ---------- navegação ---------- */
function Nav({ r }: { r: Release }) {
  const { scrollY } = useScroll();
  const [solida, setSolida] = useState(false);
  useMotionValueEvent(scrollY, "change", (y) => setSolida(y > 40));
  return (
    <header className={`nav ${solida ? "solida" : ""}`}>
      <div className="nav-inner">
        <a className="nav-marca" href="#topo"><img src="./img/icon.svg" alt="" /><span>Sistema Protocolo<small>URE Leste 3</small></span></a>
        <nav aria-label="Seções">
          <a href="#como-funciona">Como funciona</a>
          <a href="#telas">Telas</a>
          <a href="#recursos">Recursos</a>
          <a href="#instalar">Instalar</a>
        </nav>
        <a className="nav-baixar" href={r.href}>Baixar</a>
      </div>
    </header>
  );
}

/* ---------- topo: madrugada ---------- */
function Topo({ r }: { r: Release }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const cena = useTransform(scrollYProgress, [0, 1], [0, 140]);
  const cracha = useTransform(scrollYProgress, [0, 1], [0, -60]);
  const [assinado, setAssinado] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAssinado(true), 3000); return () => clearTimeout(t); }, []);
  return (
    <section className="topo" id="topo" ref={ref}>
      <motion.div className="topo-cena" style={{ y: cena }}><Nascer cx={600} /></motion.div>
      <div className="topo-inner">
        <motion.div className="topo-txt" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: 0.25 }}>
          <p className="topo-local">Recepção da Unidade Regional de Ensino Leste 3</p>
          <h1>Visitante registrado e assinado em segundos.</h1>
          <p className="topo-lead">Digite o CPF, confirme os dados e o visitante assina no próprio celular pelo QR Code. Tudo fica no computador da recepção e funciona sem internet.</p>
          <div className="topo-cta">
            <BotaoSol href={r.href} versao={r.versao} tamanho={r.tamanho} />
            <a className="btn-sec" href="#como-funciona">Ver como funciona</a>
          </div>
          <Selo r={r} />
        </motion.div>
        <motion.div className="topo-cracha" style={{ y: cracha }}><Cracha atraso={1} assinado={assinado} /></motion.div>
      </div>
    </section>
  );
}

/* ---------- fluxo: aurora ---------- */
const PASSOS = [
  { t: "Digite o CPF", d: "Ao completar os 11 números, o sistema procura o visitante. Se ele já veio antes, nada precisa ser digitado de novo." },
  { t: "Confirme com o visitante", d: "Nome, telefone e quantas visitas já fez aparecem num crachá. Enter confirma, Esc cancela e dá para corrigir ali mesmo." },
  { t: "Gere o QR", d: "Escolha o setor e o motivo, aperte Ctrl + Enter e o QR aparece na tela. O celular só precisa estar no mesmo Wi-Fi." },
  { t: "O visitante assina", d: "Ele confere os próprios dados e assina com o dedo. O atendimento fica marcado como assinado na hora, com a assinatura guardada." },
];
function ComoFunciona() {
  const [passo, setPasso] = useState(0);
  const onPasso = useCallback((n: number) => setPasso(n), []);
  return (
    <section className="band aurora" id="como-funciona">
      <div className="inner fluxo-grid">
        <div className="fluxo-txt">
          <Surge><h2>Do CPF à assinatura, sem papel.</h2></Surge>
          <div className="fluxo-passo" aria-live="polite">
            <AnimatePresence mode="wait">
              <motion.div key={passo} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: DUR.base, ease: EASE }}>
                <span className="passo-n">Passo {passo + 1} de 4</span>
                <h3>{PASSOS[passo].t}</h3>
                <p>{PASSOS[passo].d}</p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <Surge atraso={0.1}><Fluxo onPasso={onPasso} /></Surge>
      </div>
    </section>
  );
}

/* ---------- telas: manhã ---------- */
const ABAS = [
  { id: "atender", t: "Atendimento", h: "Confirme o visitante sem redigitar nada", p: "Ao completar o CPF, abre um crachá com os dados de quem já veio antes.", li: ["Nome, CPF, telefone e número de visitas", "Editar dados ali mesmo, se algo mudou", "Repetir setor e motivo da visita anterior"], img: "confirmar.png", alt: "Janela de confirmação do visitante" },
  { id: "assinar", t: "Assinatura", h: "QR na tela, assinatura no celular", p: "Não instala nada no aparelho do visitante. A sessão expira sozinha em 5 minutos.", li: ["O visitante vê os próprios dados antes de assinar", "Sem celular? Imprima a ficha e anexe depois", "Funciona com qualquer celular com câmera"], img: "qr.png", alt: "QR Code para assinatura", cel: true },
  { id: "historico", t: "Histórico", h: "Tudo guardado, fácil de achar", p: "Busque por nome, CPF, telefone ou motivo e veja a assinatura de cada atendimento.", li: ["Filtros por período, setor e situação", "Pendentes em destaque para cobrar a assinatura", "Exporte para CSV ou PDF e reimprima a ficha"], img: "detalhe.png", alt: "Detalhe de um atendimento com a assinatura" },
  { id: "painel", t: "Painel", h: "Entenda o movimento da recepção", p: "Quantas pessoas vieram, quais setores mais recebem e os horários de pico.", li: ["Hoje, 7 dias, 30 dias ou todo o período", "Taxa de assinaturas e pendências", "Clique num setor para abrir o histórico"], img: "painel.png", alt: "Painel com gráficos de atendimentos" },
  { id: "escuro", t: "Tema escuro", h: "Confortável o dia inteiro", p: "Tema escuro com um clique e uma fonte feita para leitura fácil.", li: ["Textos grandes e alto contraste", "Atalhos de teclado para tudo (aperte ?)", "A preferência fica salva no computador"], img: "painel-escuro.png", alt: "Painel no tema escuro" },
];
function Telas() {
  const [aba, setAba] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const a = ABAS[aba];
  const tecla = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = (i + d + ABAS.length) % ABAS.length;
    setAba(n); refs.current[n]?.focus();
  };
  return (
    <section className="band manha" id="telas">
      <div className="inner">
        <Surge className="sec-head"><h2>Tudo o que a recepção precisa, em cinco telas.</h2></Surge>
        <div className="abas" role="tablist" aria-label="Telas do sistema">
          {ABAS.map((x, i) => (
            <button key={x.id} ref={(el) => { refs.current[i] = el; }} role="tab" id={`aba-${x.id}`} aria-selected={i === aba} aria-controls="painel-telas" tabIndex={i === aba ? 0 : -1}
              className={`aba ${i === aba ? "on" : ""}`} onClick={() => setAba(i)} onKeyDown={(e) => tecla(e, i)}>
              {i === aba && <motion.span className="aba-fundo" layoutId="aba-fundo" transition={MOLA_UI} />}
              <span className="aba-txt">{x.t}</span>
            </button>
          ))}
        </div>
        <div className="tela" role="tabpanel" id="painel-telas" aria-labelledby={`aba-${a.id}`}>
          <AnimatePresence mode="wait">
            <motion.div key={a.id} className="tela-grid" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: DUR.base, ease: EASE }}>
              <div className="tela-txt">
                <h3>{a.h}</h3>
                <p>{a.p}</p>
                <ul>{a.li.map((t, i) => <motion.li key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * CASCATA, duration: DUR.base, ease: EASE }}>{t}</motion.li>)}</ul>
              </div>
              <div className={`tela-img ${a.cel ? "com-cel" : ""}`}>
                <Janela src={`./img/${a.img}`} alt={a.alt} />
                {a.cel && <motion.div className="tela-cel" initial={{ y: 60, opacity: 0, rotate: 6 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ ...MOLA_CRACHA, delay: 0.2 }}><Celular><img src="./img/celular.png" alt="Tela de assinatura no celular" /></Celular></motion.div>}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

/* ---------- recursos: dia ---------- */
const I = (d: ReactNode) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const RECURSOS = [
  { t: "Sem internet", d: "Funciona na rede local. Se a internet cair, a recepção continua.", ico: I(<><path d="M5 12.55a11 11 0 0 1 14.08 0" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><circle cx="12" cy="20" r="1" /></>) },
  { t: "Dados no computador", d: "Registros e assinaturas ficam só na máquina da recepção.", ico: I(<><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>) },
  { t: "Ficha impressa", d: "Imprima a ficha quando precisar e anexe a versão assinada.", ico: I(<><path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></>) },
  { t: "CSV e PDF", d: "Leve os atendimentos para a planilha ou gere um relatório.", ico: I(<><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></>) },
  { t: "Rápido no teclado", d: "Ctrl + Enter gera o QR, Ctrl + K busca, Ctrl + 1, 2, 3 troca de tela.", ico: I(<><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" /></>) },
  { t: "CPF validado", d: "CPF e telefone com máscara e verificação, sem erro de digitação.", ico: I(<><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>) },
];
function Recursos() {
  return (
    <section className="band dia" id="recursos">
      <div className="inner">
        <Surge className="sec-head"><h2>Feito para funcionar todo dia.</h2><p>Sem servidor, sem mensalidade, sem depender da internet da escola.</p></Surge>
        <ul className="crachas">
          {RECURSOS.map((x, i) => (
            <motion.li key={x.t} className="rec" style={{ transformOrigin: "50% -40px" }}
              initial={{ opacity: 0, rotate: -10, y: -30 }} whileInView={{ opacity: 1, rotate: 0, y: 0 }} viewport={{ once: true, margin: "-40px" }}
              transition={{ ...MOLA_CRACHA, delay: i * CASCATA, opacity: { duration: 0.25, delay: i * CASCATA } }}
              whileHover={{ rotate: [0, 3, -2, 1, 0], transition: { duration: 1 } }}>
              <div className="rec-furo" />
              <div className="rec-ico">{x.ico}</div>
              <h3>{x.t}</h3>
              <p>{x.d}</p>
              <div className="rec-faixa"><span>LT3</span></div>
            </motion.li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- instalar: dia ---------- */
function Instalar() {
  return (
    <section className="band instalar" id="instalar">
      <div className="inner inst-grid">
        <div>
          <Surge className="sec-head"><h2>Pronto em dois minutos.</h2><p>Baixe, instale e o sistema abre pronto para o primeiro atendimento.</p></Surge>
          <ol className="inst-passos">
            {[
              ["Baixe o instalador", "Pelo botão desta página. Ele sempre entrega a versão mais nova."],
              ["Abra o arquivo baixado", "Se o Windows mostrar o aviso azul, clique em Mais informações e depois em Executar assim mesmo."],
              ["Conecte o celular ao mesmo Wi-Fi", "O QR Code só abre em celulares na mesma rede do computador."],
            ].map(([t, d], i) => (
              <Surge as="li" key={t} atraso={i * CASCATA}><b>{t}</b><span>{d}</span></Surge>
            ))}
          </ol>
          <div className="req"><span>Windows 10 ou 11</span><span>Celular com câmera</span><span>Mesma rede Wi-Fi</span></div>
        </div>
        <Surge atraso={0.15} className="ss">
          <div className="ss-barra">O Windows protegeu o computador</div>
          <p>O Microsoft Defender SmartScreen impediu a inicialização de um aplicativo não reconhecido.</p>
          <p className="ss-link">Mais informações</p>
          <div className="ss-botoes">
            <motion.span className="ss-ok" initial={{ boxShadow: "0 0 0 0 rgba(245,165,36,0)" }} whileInView={{ boxShadow: ["0 0 0 0 rgba(245,165,36,.9)", "0 0 0 12px rgba(245,165,36,0)", "0 0 0 3px rgba(245,165,36,1)"] }} viewport={{ once: true }} transition={{ duration: 1.4, delay: 0.8 }}>Executar assim mesmo</motion.span>
            <span>Não executar</span>
          </div>
          <small>O aviso aparece porque o instalador ainda não tem assinatura digital paga. Ele não indica vírus.</small>
        </Surge>
      </div>
    </section>
  );
}

/* ---------- baixar: sol pleno ---------- */
function Baixar({ r }: { r: Release }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const sol = useTransform(scrollYProgress, [0, 1], [260, 0]);
  const brilho = useTransform(scrollYProgress, [0.3, 1], [0, 1]);
  return (
    <section className="baixar" id="baixar" ref={ref}>
      <motion.div className="baixar-brilho" style={{ opacity: brilho }} />
      <motion.div className="baixar-sol" style={{ y: sol }} />
      <div className="baixar-chao" />
      <div className="baixar-inner">
        <Surge><h2>Comece a usar hoje.</h2><p>Feito para a recepção da URE Leste 3. As novas versões aparecem aqui sozinhas.</p></Surge>
        <Surge atraso={0.1} className="baixar-cta"><BotaoSol href={r.href} versao={r.versao} tamanho={r.tamanho} /><Selo r={r} claro /></Surge>
      </div>
    </section>
  );
}

function App() {
  const r = useRelease();
  return (
    <MotionConfig reducedMotion="user">
      <a className="pular" href="#como-funciona">Pular para o conteúdo</a>
      <Nav r={r} />
      <main>
        <Topo r={r} />
        <ComoFunciona />
        <Telas />
        <Recursos />
        <Instalar />
        <Baixar r={r} />
      </main>
      <footer className="rodape">
        <div className="inner">
          <div className="rod-marca"><img src="./img/icon.svg" alt="" /><span>Sistema Protocolo<small>Unidade Regional de Ensino Leste 3</small></span></div>
          <nav aria-label="Links">
            <a href={`https://github.com/${REPO}/releases`} target="_blank" rel="noopener">Todas as versões</a>
            <a href={`https://github.com/${REPO}`} target="_blank" rel="noopener">Código no GitHub</a>
            <a href="./design.html">Design do site</a>
          </nav>
        </div>
      </footer>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
