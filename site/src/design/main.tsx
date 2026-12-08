import { StrictMode, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion, useScroll, useTransform } from "motion/react";
import { Nascer, Cracha, QR, Assinatura, Carimbo, Contador, Janela, Celular, BotaoSol, Fluxo, EASE, EASE_SOL, DUR, CASCATA, MOLA_CRACHA } from "../ui";
import "../tokens.css";
import "./design.css";

/* entra ao aparecer na tela (o conteúdo já existe; só ganha movimento) */
const Surge = ({ children, atraso = 0, className = "" }: { children: ReactNode; atraso?: number; className?: string }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }}
    transition={{ duration: DUR.lento, ease: EASE, delay: atraso }}>{children}</motion.div>
);

function Secao({ id, titulo, intro, children, faixa = "" }: { id: string; titulo: string; intro?: string; children: ReactNode; faixa?: string }) {
  return (
    <section id={id} className={`band ${faixa}`}>
      <div className="inner">
        <Surge className="sec-head"><h2>{titulo}</h2>{intro && <p>{intro}</p>}</Surge>
        {children}
      </div>
    </section>
  );
}

/* demo com botão "repetir": troca a key para remontar a animação */
function Demo({ titulo, uso, token, children, alto = false }: { titulo: string; uso: string; token: string; children: (k: number) => ReactNode; alto?: boolean }) {
  const [k, setK] = useState(0);
  return (
    <div className={`demo ${alto ? "alto" : ""}`}>
      <div className="demo-palco" key={k}>{children(k)}</div>
      <div className="demo-txt">
        <div className="demo-tit"><h3>{titulo}</h3><button type="button" className="repetir" onClick={() => setK(k + 1)} aria-label={`Repetir: ${titulo}`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></svg>Repetir</button></div>
        <p>{uso}</p>
        <code>{token}</code>
      </div>
    </div>
  );
}

function Curva({ pts, cor }: { pts: readonly number[]; cor: string }) {
  const [a, b, c, d] = pts;
  return (
    <motion.svg viewBox="-4 -4 108 108" className="curva" aria-hidden="true" initial="off" whileInView="on" viewport={{ once: true, amount: 0.3 }}>
      <path d="M0 100 H100 M0 0 V100" stroke="var(--line)" strokeWidth="1.5" fill="none" />
      <motion.path d={`M0 100 C${a * 100} ${100 - b * 100} ${c * 100} ${100 - d * 100} 100 0`} stroke={cor} strokeWidth="4" fill="none" strokeLinecap="round"
        variants={{ off: { pathLength: 0 }, on: { pathLength: 1 } }} transition={{ duration: 1.2, ease: EASE }} />
    </motion.svg>
  );
}

/* demo de rolagem: o dia nasce conforme a caixa rola */
function RolagemDia() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ container: ref });
  const sol = useTransform(scrollYProgress, [0, 1], [120, -10]);
  const ceu = useTransform(scrollYProgress, [0, 0.5, 1], ["#06102a", "#16407f", "#f5a524"]);
  const fases = ["Madrugada · topo", "Aurora · fluxo", "Manhã · telas", "Dia · recursos", "Sol pleno · download"];
  return (
    <div className="rolagem">
      <motion.div className="rolagem-ceu" style={{ background: ceu }}>
        <motion.div className="rolagem-sol" style={{ y: sol }} />
        <div className="rolagem-chao" />
      </motion.div>
      <div className="rolagem-lista" ref={ref} tabIndex={0} aria-label="Role para ver o dia nascer">
        {fases.map((f) => <div key={f} className="rolagem-item">{f}</div>)}
        <div className="rolagem-fim">Role de volta para cima</div>
      </div>
    </div>
  );
}

const CORES = [
  { nome: "Marinho noite", hex: "#06102A", papel: "Céu do topo, rodapé", cls: "sw-950" },
  { nome: "Marinho", hex: "#0B2550", papel: "Faixa do crachá, fundo das seções escuras", cls: "sw-900" },
  { nome: "Marinho ação", hex: "#16407F", papel: "Links, botões secundários, gráficos", cls: "sw-700" },
  { nome: "Sol", hex: "#F5A524", papel: "Só o botão de baixar e o que pede atenção", cls: "sw-sol" },
  { nome: "Luz", hex: "#FFC247", papel: "Brilho do sol, destaque em fundo escuro", cls: "sw-luz" },
  { nome: "Aurora", hex: "#FF8A3D", papel: "Só no brilho do horizonte, nunca em texto", cls: "sw-aurora" },
  { nome: "Névoa", hex: "#F2F5FA", papel: "Fundo das seções claras", cls: "sw-nevoa" },
  { nome: "Papel", hex: "#FFFFFF", papel: "Cartões, crachás, telas", cls: "sw-papel" },
];

const MAPA = [
  { nome: "Topo", fase: "Madrugada", wf: "wf-topo", conteudo: "Título, botão de baixar com a versão atual e a cena do sol nascendo com o crachá pendurado.", mov: "Sol sobe 1,8 s · crachá chega com mola · botão com brilho" },
  { nome: "O fluxo", fase: "Aurora", wf: "wf-fluxo", conteudo: "A peça principal rodando: CPF, confirmação, QR e assinatura, com os quatro passos clicáveis.", mov: "Troca de cena · QR se monta · assinatura se desenha · carimbo" },
  { nome: "As telas", fase: "Manhã", wf: "wf-telas", conteudo: "Prints reais em janelas grandes, uma aba por tela: atendimento, histórico, painel, celular, tema escuro.", mov: "Inclinação 3D com o mouse · troca de aba deslizando" },
  { nome: "Recursos", fase: "Dia", wf: "wf-rec", conteudo: "Seis crachás, um por recurso: sem internet, dados no computador, ficha, CSV e PDF, atalhos, CPF validado.", mov: "Crachás entram em cascata e balançam ao passar o mouse" },
  { nome: "Instalar", fase: "Dia", wf: "wf-inst", conteudo: "Três passos e o aviso do Windows desenhado, com o botão certo destacado.", mov: "Passos em cascata · destaque pulsa uma vez" },
  { nome: "Baixar", fase: "Sol pleno", wf: "wf-cta", conteudo: "O sol termina de nascer atrás do botão de baixar. Data da versão e link para o que mudou.", mov: "Sol ligado à rolagem · contador da versão" },
  { nome: "Rodapé", fase: "Noite", wf: "wf-rod", conteudo: "URE Leste 3, todas as versões, código no GitHub.", mov: "Nenhum" },
];

function App() {
  const topo = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: topo, offset: ["start start", "end start"] });
  const parallax = useTransform(scrollYProgress, [0, 1], [0, 120]);
  return (
    <MotionConfig reducedMotion="user">
      <header className="topo" ref={topo}>
        <motion.div className="topo-cena" style={{ y: parallax }}><Nascer cx={590} /></motion.div>
        <div className="topo-inner">
          <motion.div className="topo-txt" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: 0.3 }}>
            <div className="marca"><img src="./img/icon.svg" alt="" /><span>Protocolo LT3<small>Design do site</small></span></div>
            <h1>O dia nasce na recepção.</h1>
            <p>Esta é a linguagem do novo site do Sistema Protocolo: a ideia, as cores, o tipo, os movimentos e cada seção. Tudo aqui já roda em React com Motion, com as mesmas peças que o site vai usar.</p>
            <nav className="indice">
              {[["ideia", "Ideia"], ["cor", "Cor"], ["tipo", "Tipo"], ["movimento", "Movimento"], ["peca", "Peça principal"], ["componentes", "Componentes"], ["mapa", "Mapa do site"], ["regras", "Regras"]].map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}
            </nav>
          </motion.div>
          <div className="topo-cracha"><Cracha atraso={1.1} /></div>
        </div>
      </header>

      <main>
        <Secao id="ideia" titulo="Uma ideia: o amanhecer da Leste" intro="O ícone do app já traz o sol nascendo atrás de um crachá. O site estica essa imagem pela página inteira: quem rola vê o dia clarear até o botão de baixar.">
          <div className="ideias">
            {[
              { t: "Leste", d: "O sol nasce no leste. A página começa de madrugada e termina em sol pleno. O âmbar marca só o que pede ação.", ico: <svg viewBox="0 0 48 48"><circle cx="24" cy="30" r="11" fill="var(--sol-500)" /><path d="M4 34h40" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" /><path d="M24 8v6M10 14l4 4M38 14l-4 4" stroke="var(--sol-500)" strokeWidth="3" strokeLinecap="round" /></svg> },
              { t: "Crachá", d: "Os cartões do site são crachás: furo, presilha e a faixa LT3. Chegam pendurados e balançam com uma mola.", ico: <svg viewBox="0 0 48 48"><rect x="11" y="10" width="26" height="32" rx="4" fill="var(--card)" stroke="var(--ink)" strokeWidth="3" /><rect x="19" y="15" width="10" height="3" rx="1.5" fill="var(--ink)" /><rect x="11" y="34" width="26" height="8" fill="var(--marinho-900)" /></svg> },
              { t: "Fluxo", d: "Em vez de explicar com texto, o site mostra o atendimento acontecendo: CPF, confirmação, QR e assinatura.", ico: <svg viewBox="0 0 48 48"><path d="M6 36c8-20 14-20 16-6s10 8 20-14" fill="none" stroke="var(--marinho-700)" strokeWidth="3.5" strokeLinecap="round" /><circle cx="42" cy="16" r="4" fill="var(--sol-500)" /></svg> },
            ].map((x, i) => (
              <Surge key={x.t} atraso={i * CASCATA} className="ideia">
                <div className="ideia-ico">{x.ico}</div><h3>{x.t}</h3><p>{x.d}</p>
              </Surge>
            ))}
          </div>
          <Surge className="linha-dia">
            <div className="ld-barra" />
            <div className="ld-rotulos"><span>Topo<small>madrugada</small></span><span>Fluxo<small>aurora</small></span><span>Telas<small>manhã</small></span><span>Recursos<small>dia</small></span><span>Baixar<small>sol pleno</small></span></div>
          </Surge>
        </Secao>

        <Secao id="cor" titulo="Cor" intro="As cores são as do app. O marinho domina, o branco dá respiro e o sol aparece pouco, para chamar a atenção quando aparece." faixa="nevoa">
          <div className="cores">
            {CORES.map((c, i) => (
              <Surge key={c.hex} atraso={i * 0.04} className={`cor ${c.cls}`}>
                <div className="cor-campo"><span>{c.hex}</span></div>
                <strong>{c.nome}</strong><p>{c.papel}</p>
              </Surge>
            ))}
          </div>
          <Surge className="proporcao">
            <h3>Proporção na página</h3>
            <motion.div className="prop-barra" initial="off" whileInView="on" viewport={{ once: true, amount: 0.3 }}>
              <motion.span className="p-mar" variants={{ off: { width: 0 }, on: { width: "55%" } }} transition={{ duration: 1, ease: EASE }}>Marinho 55%</motion.span>
              <motion.span className="p-bra" variants={{ off: { width: 0 }, on: { width: "33%" } }} transition={{ duration: 1, ease: EASE, delay: 0.1 }}>Branco e névoa 33%</motion.span>
              <motion.span className="p-sol" variants={{ off: { width: 0 }, on: { width: "9%" } }} transition={{ duration: 1, ease: EASE, delay: 0.2 }}>Sol</motion.span>
              <motion.span className="p-aur" variants={{ off: { width: 0 }, on: { width: "3%" } }} transition={{ duration: 1, ease: EASE, delay: 0.3 }} />
            </motion.div>
            <div className="degrade"><span>Degradê do amanhecer: só no céu, nunca atrás de texto</span></div>
          </Surge>
        </Secao>

        <Secao id="tipo" titulo="Tipo" intro="Atkinson Hyperlegible Next, a versão nova da mesma família do app, feita para leitura fácil. O peso extra-negrito dá voz aos títulos. A versão mono fica só para CPF, telefone e números de versão.">
          <div className="tipos">
            {[
              { n: "Título do topo", s: "800 · 72px · altura 1,02", ex: "O dia nasce na recepção.", cls: "t-display" },
              { n: "Título de seção", s: "800 · 44px · altura 1,08", ex: "Do CPF à assinatura", cls: "t-h2" },
              { n: "Título de cartão", s: "700 · 22px", ex: "Funciona sem internet", cls: "t-h3" },
              { n: "Texto", s: "400 · 17px · altura 1,6", ex: "O visitante confere os próprios dados e assina com o dedo na tela do celular.", cls: "t-corpo" },
              { n: "Dados", s: "Mono 600 · 15px", ex: "092.275.377-67 · v0.1.0", cls: "t-mono" },
            ].map((t, i) => (
              <Surge key={t.n} atraso={i * CASCATA} className="tipo">
                <div className="tipo-meta"><strong>{t.n}</strong><span>{t.s}</span></div>
                <div className={t.cls}>{t.ex}</div>
              </Surge>
            ))}
          </div>
        </Secao>

        <Secao id="movimento" titulo="Movimento" intro="Cada animação conta um pedaço da história do atendimento. Nenhuma fica em loop chamando atenção. Quem ativa a opção de reduzir movimento no sistema vê tudo parado e completo." faixa="escuro">
          <div className="tokens">
            <div className="token"><Curva pts={EASE} cor="var(--sol-300)" /><div><strong>Saída suave</strong><code>[0.2, 0.8, 0.2, 1]</code><span>Tudo que entra na tela</span></div></div>
            <div className="token"><Curva pts={EASE_SOL} cor="#ff8a3d" /><div><strong>Nascer</strong><code>[0.16, 1, 0.3, 1]</code><span>O sol e o brilho do céu</span></div></div>
            <div className="token dur"><motion.div className="dur-lista" initial="off" whileInView="on" viewport={{ once: true, amount: 0.3 }}>
              {[["Rápido", DUR.rapido], ["Base", DUR.base], ["Lento", DUR.lento], ["Nascer", DUR.nascer]].map(([n, d]) => (
                <div key={n as string}><span>{n}</span><div className="dur-trilho"><motion.i variants={{ off: { width: 0 }, on: { width: `${((d as number) / 1.8) * 100}%` } }} transition={{ duration: d as number, ease: EASE }} /></div><code>{(d as number).toFixed(2)} s</code></div>
              ))}
            </motion.div></div>
            <div className="token"><motion.div className="mola-demo" initial="off" whileInView="on" viewport={{ once: true, amount: 0.3 }}><motion.div className="mini-cracha" style={{ transformOrigin: "50% -30px" }} variants={{ off: { rotate: -28 }, on: { rotate: 0 } }} whileHover={{ rotate: [0, 14, -9, 5, 0], transition: { duration: 1.2 } }} transition={MOLA_CRACHA}><i /></motion.div></motion.div><div><strong>Mola do crachá</strong><code>stiffness 140, damping 8</code><span>Passe o mouse no crachá</span></div></div>
          </div>

          <div className="demos">
            <Demo titulo="O sol nasce" uso="Só no topo e no botão final. Uma vez por visita." token="duração 1,8 s · curva Nascer" alto>{() => <Nascer className="demo-cena" />}</Demo>
            <Demo titulo="O crachá chega" uso="Cartões de recurso e a confirmação do visitante." token="mola 140/8 · origem no topo">{() => <Cracha />}</Demo>
            <Demo titulo="O QR se monta" uso="Mostra que o código é gerado na hora, da quina para o centro." token="0,28 s por módulo · atraso (x+y)·18 ms">{() => <QR />}</Demo>
            <Demo alto titulo="A assinatura se desenha" uso="O momento final do fluxo, seguido do carimbo." token="traço 1,6 s · carimbo mola 520/18">{() => <div className="ass-demo"><Assinatura /><div className="ass-carimbo"><motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 2.1 }}><Carimbo /></motion.div></div></div>}</Demo>
            <Demo titulo="Cascata" uso="Listas e grades entram uma peça depois da outra." token="0,07 s entre itens · sobe 24 px">{() => (
              <div className="cascata">{["Sem internet", "Dados no computador", "Ficha impressa", "Exporta CSV e PDF"].map((t, i) => (
                <motion.div key={t} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: i * CASCATA }}>{t}</motion.div>))}</div>)}</Demo>
            <Demo titulo="Número que conta" uso="Só para dados reais, como o tamanho e a versão do instalador." token="1,4 s · saída suave">{() => <div className="contador"><Contador ate={88} /><span>MB · instalador</span></div>}</Demo>
            <Demo alto titulo="Rolagem que amanhece" uso="O céu muda com a rolagem da página inteira. Role dentro da caixa." token="useScroll → cor do céu e altura do sol">{() => <RolagemDia />}</Demo>
            <Demo alto titulo="Inclinação 3D" uso="Prints do sistema respondem ao mouse. No celular ficam parados." token="até 8° · mola 160/18">{() => <Janela src="./img/painel.png" alt="Painel do sistema" />}</Demo>
          </div>
        </Secao>

        <Secao id="peca" titulo="A peça principal: o atendimento em 12 segundos" intro="Fica logo abaixo do topo. Roda sozinha e qualquer passo pode ser clicado. É ela que mostra o produto sem pedir leitura.">
          <Surge><Fluxo /></Surge>
        </Secao>

        <Secao id="componentes" titulo="Componentes" faixa="nevoa">
          <div className="comps">
            <Surge className="comp comp-btn">
              <h3>Botão de baixar</h3>
              <p>O único botão âmbar do site. Sobe ao passar o mouse e afunda ao clicar. A versão e o tamanho vêm do GitHub.</p>
              <div className="comp-palco escuro"><BotaoSol /><a className="btn-sec" href="#mapa">Ver todas as versões</a></div>
            </Surge>
            <Surge className="comp" atraso={0.05}>
              <h3>Selo da versão</h3>
              <p>Fica embaixo do botão e vem direto da última release do GitHub.</p>
              <div className="comp-palco"><div className="selo"><motion.i animate={{ scale: [1, 1.5, 1] }} transition={{ duration: 2, repeat: Infinity }} />Versão 0.1.0 · publicada em 7 de dezembro de 2026 · <a href="#mapa">o que mudou</a></div></div>
            </Surge>
            <Surge className="comp" atraso={0.1}>
              <h3>Crachá de recurso</h3>
              <p>Substitui os cartões comuns. Ícone na presilha, título e uma frase.</p>
              <div className="comp-palco"><div className="rec-cracha"><div className="rc-furo" /><div className="rc-ico"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12.55a11 11 0 0 1 14.08 0" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><circle cx="12" cy="20" r="1" /></svg></div><strong>Sem internet</strong><span>Funciona na rede local. Se a internet cair, a recepção continua.</span><div className="rc-faixa" /></div></div>
            </Surge>
            <Surge className="comp comp-larga" atraso={0.05}>
              <h3>Janela e celular</h3>
              <p>Prints reais, sempre dentro de uma moldura. A janela inclina com o mouse e o celular fica à frente.</p>
              <div className="comp-palco duo"><Janela src="./img/atendimento.png" alt="Tela de atendimento" /><Celular><img src="./img/celular.png" alt="Tela de assinatura no celular" /></Celular></div>
            </Surge>
          </div>
        </Secao>

        <Secao id="mapa" titulo="Mapa do site" intro="Sete seções, de cima para baixo. A fase do dia define o fundo de cada uma.">
          <ol className="mapa">
            {MAPA.map((m, i) => (
              <Surge key={m.nome} atraso={i * 0.05} className="mapa-linha">
                <li>
                  <div className={`wf ${m.wf}`}><i /><i /><i /><i /></div>
                  <div className="mapa-txt"><div className="mapa-tit"><h3>{m.nome}</h3><span className="fase">{m.fase}</span></div><p>{m.conteudo}</p><span className="mapa-mov">{m.mov}</span></div>
                </li>
              </Surge>
            ))}
          </ol>
        </Secao>

        <Secao id="regras" titulo="Regras" faixa="nevoa">
          <div className="regras">
            <Surge className="regra faca"><h3>Faça</h3><ul>
              <li>Usar só prints com visitantes fictícios.</li>
              <li>Deixar o âmbar para o botão de baixar e para o que pede ação.</li>
              <li>Animar uma vez, quando a peça entra na tela.</li>
              <li>Manter textos de 17 px e contraste alto, como no app.</li>
              <li>Pegar versão, data e tamanho do GitHub, sem digitar à mão.</li>
            </ul></Surge>
            <Surge className="regra evite" atraso={0.06}><h3>Evite</h3><ul>
              <li>Loops que chamam atenção o tempo todo.</li>
              <li>Degradê atrás de texto.</li>
              <li>Números inventados, depoimentos ou selos.</li>
              <li>Mais de um botão âmbar na mesma tela.</li>
              <li>Animar prints de dados reais de visitantes.</li>
            </ul></Surge>
          </div>
        </Secao>
      </main>

      <footer className="rodape"><div className="inner">
        <span>Protocolo LT3 · design do site · versão para aprovação</span>
        <span>React 18 · Motion 12 · Atkinson Hyperlegible Next</span>
      </div></footer>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
