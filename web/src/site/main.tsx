import { StrictMode, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import { Nascer, Cracha, Janela, Celular, BotaoEntrar, Fluxo, EASE, DUR, CASCATA, MOLA_CRACHA, MOLA_UI } from "./ui";
import "./tokens.css";
import "./site.css";
import { APP, BotaoManual, Nav, Rodape, Selo } from "./comum";

const Surge = ({ children, atraso = 0, className = "", as = "div" }: { children: ReactNode; atraso?: number; className?: string; as?: "div" | "li" }) => {
  const M = as === "li" ? motion.li : motion.div;
  return <M className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: DUR.lento, ease: EASE, delay: atraso }}>{children}</M>;
};

/* ---------- topo: madrugada ---------- */
function Topo() {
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
          <p className="topo-lead">Digite o CPF, confirme os dados e o visitante assina no próprio celular pelo QR Code. Agora direto no navegador: nada para instalar, e se a internet cair a recepção continua atendendo.</p>
          <div className="topo-cta">
            <BotaoEntrar />
            <BotaoManual />
          </div>
          <Selo />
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
  { t: "Gere o QR", d: "Escolha o setor e o motivo, aperte Ctrl + Enter e o QR aparece na tela. O celular usa a própria internet: 4G ou qualquer Wi-Fi." },
  { t: "O visitante assina", d: "Ele confere os próprios dados e assina com o dedo. A recepção vê o atendimento assinado na hora, sem recarregar nada." },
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
  { id: "atender", t: "Atendimento", h: "Confirme o visitante sem redigitar nada", p: "Ao completar o CPF, abre um crachá com os dados de quem já veio antes.", li: ["Nome, CPF, telefone e número de visitas", "Editar dados ali mesmo, se algo mudou", "Nova visita repete o setor da anterior"], img: "confirmar.png", alt: "Janela de confirmação do visitante" },
  { id: "assinar", t: "Assinatura", h: "QR na tela, assinatura no celular", p: "Não instala nada no aparelho do visitante. O QR vale por 5 minutos e só uma vez.", li: ["O visitante confere os dados antes de assinar", "CPF e telefone aparecem mascarados no celular", "Sem celular? Imprima a ficha e anexe depois"], img: "qr.png", alt: "QR Code para assinatura", cel: true },
  { id: "historico", t: "Histórico", h: "Tudo guardado, fácil de achar", p: "Busque por nome, CPF, telefone ou motivo e veja a assinatura de cada atendimento.", li: ["Filtros por período, setor e situação", "Pendentes em destaque para cobrar a assinatura", "Exporte para CSV ou PDF e reimprima a ficha"], img: "detalhe.png", alt: "Detalhe de um atendimento com a assinatura" },
  { id: "painel", t: "Painel", h: "Entenda o movimento da recepção", p: "Quantas pessoas vieram, quais setores mais recebem e os horários de pico.", li: ["Hoje, 7 dias, 30 dias ou todo o período", "Taxa de assinaturas e pendências", "Clique num setor para abrir o histórico"], img: "painel.png", alt: "Painel com gráficos de atendimentos" },
  { id: "escuro", t: "Tema escuro", h: "Confortável o dia inteiro", p: "Tema escuro com um clique e uma fonte feita para leitura fácil.", li: ["Textos grandes e alto contraste", "Atalhos de teclado para tudo (aperte ?)", "Movimento reduzido, se o computador pedir"], img: "historico-escuro.png", alt: "Histórico no tema escuro" },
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
                <Janela src={`/img/telas/${a.img}`} alt={a.alt} titulo="protocolo · recepção" />
                {a.cel && <motion.div className="tela-cel" initial={{ y: 60, opacity: 0, rotate: 6 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ ...MOLA_CRACHA, delay: 0.2 }}><Celular><img src="/img/telas/celular.png" alt="Tela de assinatura no celular" /></Celular></motion.div>}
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
  { t: "Nada para instalar", d: "Abre no Chrome ou no Edge. Sem instalador, sem aviso do Windows, sem depender de liberação na máquina.", ico: I(<><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M2 9h20" /><path d="M6 6.5h.01M9 6.5h.01" /></>) },
  { t: "Internet caiu? Continua", d: "Atendimentos e anexos ficam guardados no navegador e sobem sozinhos quando a conexão volta.", ico: I(<><path d="M5 12.55a11 11 0 0 1 14.08 0" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><circle cx="12" cy="20" r="1" /></>) },
  { t: "Histórico protegido", d: "Nada se perde: até o que é excluído fica guardado na nuvem, com quem fez e quando.", ico: I(<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></>) },
  { t: "Cada um com seu acesso", d: "Recepção, somente leitura ou administrador. Quem abriu cada assinatura fica registrado.", ico: I(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>) },
  { t: "Ficha, CSV e PDF", d: "Imprima a ficha quando precisar, anexe a versão assinada e leve tudo para a planilha.", ico: I(<><path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></>) },
  { t: "Rápido no teclado", d: "Ctrl + Enter gera o QR, Ctrl + K busca, Ctrl + L começa outro atendimento, Alt + 1, 2, 3 troca de tela.", ico: I(<><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" /></>) },
];
function Recursos() {
  return (
    <section className="band dia" id="recursos">
      <div className="inner">
        <Surge className="sec-head"><h2>Feito para funcionar todo dia.</h2><p>Os dados ficam na nuvem, com cópia de tudo, e a recepção não para quando a internet oscila.</p></Surge>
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

/* ---------- começar: dia ---------- */
function Comecar() {
  return (
    <section className="band instalar" id="comecar">
      <div className="inner inst-grid">
        <div>
          <Surge className="sec-head"><h2>Pronto no primeiro acesso.</h2><p>Ninguém se cadastra sozinho: o administrador convida cada pessoa pelo e-mail.</p></Surge>
          <ol className="inst-passos">
            {[
              ["Receba o convite", "Chega um e-mail com o link para criar a sua senha (8 caracteres ou mais)."],
              ["Entre pelo navegador", "Use o Chrome ou o Edge e salve o endereço nos favoritos da recepção."],
              ["Atenda o primeiro visitante", "Digite o CPF e siga a tela. O celular do visitante precisa de internet."],
            ].map(([t, d], i) => (
              <Surge as="li" key={t} atraso={i * CASCATA}><b>{t}</b><span>{d}</span></Surge>
            ))}
          </ol>
          <div className="req"><span>Chrome ou Edge atualizado</span><span>Internet na recepção</span><span>Celular com câmera</span></div>
          <a className="link-manual" href="/manual/">Manual completo de uso e solução de problemas <span aria-hidden="true">→</span></a>
        </div>
        <Surge atraso={0.15} className="conv">
          <div className="conv-barra"><span className="conv-ico">@</span>Caixa de entrada</div>
          <div className="conv-mail">
            <span className="conv-de">Sistema Protocolo · URE Leste 3</span>
            <b>Você foi convidado para o Sistema Protocolo</b>
            <p>O administrador da recepção liberou o seu acesso. Clique no botão para criar a sua senha e entrar.</p>
            <motion.span className="conv-btn" initial={{ boxShadow: "0 0 0 0 rgba(245,165,36,0)" }}
              whileInView={{ boxShadow: ["0 0 0 0 rgba(245,165,36,.9)", "0 0 0 12px rgba(245,165,36,0)", "0 0 0 3px rgba(245,165,36,1)"] }}
              viewport={{ once: true }} transition={{ duration: 1.4, delay: 0.8 }}>Criar minha senha</motion.span>
          </div>
          <small>Não recebeu? Confira a pasta de spam ou peça ao administrador para enviar de novo.</small>
        </Surge>
      </div>
    </section>
  );
}

/* ---------- entrar: sol pleno ---------- */
function Entrar() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const sol = useTransform(scrollYProgress, [0, 1], [260, 0]);
  const brilho = useTransform(scrollYProgress, [0.3, 1], [0, 1]);
  return (
    <section className="baixar" id="entrar" ref={ref}>
      <motion.div className="baixar-brilho" style={{ opacity: brilho }} />
      <motion.div className="baixar-sol" style={{ y: sol }} />
      <div className="baixar-chao" />
      <div className="baixar-inner">
        <Surge><h2>Comece a usar hoje.</h2><p>Feito para a recepção da URE Leste 3. As novidades chegam sozinhas: é só recarregar a página.</p></Surge>
        <Surge atraso={0.1} className="baixar-cta"><div className="baixar-botoes"><BotaoEntrar href={APP} /><BotaoManual claro /></div><Selo claro /></Surge>
      </div>
    </section>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <a className="pular" href="#como-funciona">Pular para o conteúdo</a>
      <Nav links={[["#como-funciona", "Como funciona"], ["#telas", "Telas"], ["#recursos", "Recursos"], ["#comecar", "Começar"], ["/manual/", "Manual"]]} />
      <main>
        <Topo />
        <ComoFunciona />
        <Telas />
        <Recursos />
        <Comecar />
        <Entrar />
      </main>
      <Rodape />
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
