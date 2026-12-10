import { StrictMode, useEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import { Nascer, BotaoEntrar, EASE, DUR, MOLA_UI, CASCATA } from "./ui";
import { APP, Nav, Rodape, Selo } from "./comum";
import "./tokens.css";
import "./site.css";
import "./manual.css";

const SUMARIO: [string, string][] = [
  ["antes", "Antes de começar"],
  ["entrar", "Primeiro acesso"],
  ["teste", "Primeiro atendimento"],
  ["sem-internet", "Quando a internet cai"],
  ["acessos", "Permissões e usuários"],
  ["imprimir", "Imprimir a ficha"],
  ["antigo", "Vindo do programa antigo"],
  ["problemas", "Resolver problemas"],
];

/* ---------- utilidades ---------- */
const Surge = ({ children, atraso = 0, className = "" }: { children: ReactNode; atraso?: number; className?: string }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: DUR.lento, ease: EASE, delay: atraso }}>{children}</motion.div>
);

const Kbd = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

function Aviso({ tipo = "info", titulo, children }: { tipo?: "info" | "atencao" | "ok"; titulo: string; children: ReactNode }) {
  return <div className={`aviso ${tipo}`}><strong>{titulo}</strong><div>{children}</div></div>;
}

function Passo({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <Surge className="passo">
      <div className="passo-txt">
        <div className="passo-tit"><span className="passo-num">{n}</span><h3>{titulo}</h3></div>
        <div className="passo-corpo">{children}</div>
      </div>
    </Surge>
  );
}

function Secao({ id, titulo, intro, children }: { id: string; titulo: string; intro?: ReactNode; children: ReactNode }) {
  const i = SUMARIO.findIndex(([x]) => x === id);
  return (
    <section id={id} className="m-secao" data-secao>
      <Surge className="m-head">
        <span className="m-etapa">{id === "problemas" ? "Ajuda" : `Parte ${i + 1}`}</span>
        <h2>{titulo}</h2>
        {intro && <p>{intro}</p>}
      </Surge>
      {children}
    </section>
  );
}

/* ---------- checklist do primeiro atendimento ---------- */
const CHECK = [
  "Entre no sistema com o seu e-mail e a sua senha.",
  "Na tela Atender, digite um CPF de teste (o seu, por exemplo) e preencha nome e telefone.",
  "Escolha um setor, escreva o motivo e aperte Ctrl + Enter para gerar o QR.",
  "Aponte a câmera do celular para o QR e toque no link que aparece.",
  "Confira os dados, assine com o dedo e toque em Enviar assinatura.",
  "Confira no computador: aparece Assinatura recebida com sucesso e o atendimento fica como Assinado no Histórico.",
];
function Checklist() {
  const [feitos, setFeitos] = useState<boolean[]>(() => CHECK.map(() => false));
  const n = feitos.filter(Boolean).length;
  return (
    <div className="check">
      <div className="check-topo">
        <span><b>{n}</b> de {CHECK.length} feitos</span>
        <div className="check-trilho"><motion.i animate={{ width: `${(n / CHECK.length) * 100}%` }} transition={MOLA_UI} /></div>
      </div>
      <ul>
        {CHECK.map((t, i) => (
          <li key={t}>
            <label className={feitos[i] ? "feito" : ""}>
              <input type="checkbox" checked={feitos[i]} onChange={() => setFeitos((f) => f.map((v, j) => (j === i ? !v : v)))} />
              <span className="check-box" aria-hidden="true">{feitos[i] && <motion.svg viewBox="0 0 24 24" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={MOLA_UI}><path d="M20 6 9 17l-5-5" /></motion.svg>}</span>
              <span>{t}</span>
            </label>
          </li>
        ))}
      </ul>
      <AnimatePresence>{n === CHECK.length && <motion.div className="check-fim" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>Tudo certo. A recepção está pronta para atender. Se quiser, exclua o atendimento de teste pelo Histórico.</motion.div>}</AnimatePresence>
    </div>
  );
}

/* ---------- problemas ---------- */
type Problema = { cat: string; titulo: string; msg?: string; causa: string; passos: ReactNode[] };
const PROBLEMAS: Problema[] = [
  { cat: "Entrar", titulo: "Não recebi o e-mail de convite", causa: "O convite vai para o e-mail que o administrador cadastrou. Às vezes cai no spam, ou o endereço foi digitado errado.",
    passos: ["Procure na caixa de spam ou lixo eletrônico por Sistema Protocolo.", "Peça ao administrador para conferir o seu e-mail na tela Usuários e enviar o convite de novo."] },
  { cat: "Entrar", titulo: "Esqueci a minha senha", msg: "E-mail ou senha incorretos.", causa: "A senha é pessoal e ninguém consegue vê-la, nem o administrador.",
    passos: ["Na tela de entrada, digite o seu e-mail e clique em Esqueci minha senha.", "Abra o link que chega no e-mail e crie uma senha nova (8 caracteres ou mais)."] },
  { cat: "Entrar", titulo: "Aparece Acesso não liberado", msg: "Sua conta ainda não tem permissão. Fale com um administrador.", causa: "A conta existe, mas ainda não recebeu uma permissão (recepção, somente leitura ou administrador).",
    passos: ["Peça a um administrador para conferir a sua permissão na tela Usuários.", "Depois que ele liberar, clique em Sair e entre de novo."] },
  { cat: "Entrar", titulo: "Não vejo a tela Atender nem o botão Novo atendimento", causa: "A sua permissão é Somente leitura: dá para consultar o histórico e o painel, mas não registrar.",
    passos: ["Se você trabalha na recepção, peça ao administrador para mudar a sua permissão para Recepção."] },
  { cat: "Celular e QR", titulo: "O QR não aparece e surge um aviso de conexão", msg: "Sem conexão: não dá para gerar o QR agora.", causa: "O QR precisa da internet do computador para criar o link de assinatura. O atendimento já ficou salvo mesmo assim.",
    passos: ["Clique em Imprimir ficha e peça a assinatura no papel.", "Quando a internet voltar, abra o atendimento no Histórico e clique em Gerar QR para assinatura, ou anexe a ficha assinada."] },
  { cat: "Celular e QR", titulo: "O primeiro QR do dia demora", causa: "O servidor do sistema descansa quando ninguém usa por um tempo. O primeiro pedido do dia pode levar até um minuto para acordá-lo.",
    passos: ["Espere: o QR aparece sozinho.", "Enquanto o sistema fica aberto, ele mantém o servidor acordado. Deixe a aba aberta durante o expediente."] },
  { cat: "Celular e QR", titulo: "O celular diz que o link é inválido ou expirou", msg: "Link inválido ou expirado. Peça um novo QR code na recepção.", causa: "Cada QR vale por 5 minutos e só uma vez. Um QR novo do mesmo atendimento cancela o anterior.",
    passos: ["No computador, clique em Gerar novo QR (ou abra o atendimento no Histórico e gere de novo).", "Peça ao visitante para escanear o QR novo."] },
  { cat: "Celular e QR", titulo: "O celular não abre a página", causa: "O celular do visitante precisa de internet própria: dados móveis (4G ou 5G) ou qualquer Wi-Fi.",
    passos: ["Confira se o celular tem internet: abra qualquer site nele.", "Se a câmera não reconhecer o QR, clique em Copiar link no computador e mande o link de outro jeito, ou use outro celular.", "Sem celular? Imprima a ficha e anexe depois."] },
  { cat: "Sem internet", titulo: "A barra lateral mostra Na fila", causa: "Há atendimentos ou anexos guardados neste navegador que ainda não chegaram à nuvem. Eles sobem sozinhos quando a internet volta.",
    passos: ["Não é preciso fazer nada: o envio é tentado a cada 30 segundos e assim que a conexão volta.", "Para tentar na hora, clique no botão Na fila.", "Não limpe os dados de navegação e não use janela anônima enquanto houver itens na fila."] },
  { cat: "Sem internet", titulo: "Anexo recusado pela nuvem", msg: "anexo(s) recusado(s) pela nuvem. Anexe o arquivo de novo.", causa: "O arquivo chegou corrompido ou num formato que o sistema não aceita.",
    passos: ["Abra o atendimento no Histórico e use Anexar de novo.", "Formatos aceitos: PNG, JPG ou PDF, até 15 MB."] },
  { cat: "Impressão", titulo: "A ficha sai com data e endereço da página", causa: "O navegador acrescenta cabeçalho e rodapé na impressão.",
    passos: ["Na janela de impressão, abra Mais configurações.", "Desmarque Cabeçalhos e rodapés. O navegador lembra dessa escolha."] },
  { cat: "Impressão", titulo: "O visitante não tem celular", causa: "Nem todo mundo tem celular com câmera, bateria ou internet.",
    passos: ["Clique em Imprimir ficha e peça a assinatura no papel.", "Depois, digitalize ou fotografe a ficha assinada e use Anexar no detalhe do atendimento.", "Formatos aceitos: PNG, JPG ou PDF."] },
  { cat: "Dados", titulo: "Excluí um atendimento sem querer", causa: "A exclusão tira o atendimento da lista, mas uma cópia fica guardada na nuvem, com quem excluiu e quando.",
    passos: ["Fale com o responsável pelo sistema: ele consegue recuperar o registro pela cópia guardada.", "Enquanto isso, se for preciso, registre o atendimento de novo."] },
];

function Problemas() {
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState("Todos");
  const [aberto, setAberto] = useState<string | null>(PROBLEMAS[4].titulo);
  const cats = ["Todos", ...Array.from(new Set(PROBLEMAS.map((p) => p.cat)))];
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const lista = useMemo(() => PROBLEMAS.filter((p) => (cat === "Todos" || p.cat === cat) && (!busca || norm(`${p.titulo} ${p.msg ?? ""} ${p.causa}`).includes(norm(busca)))), [busca, cat]);
  return (
    <div className="probs">
      <div className="probs-filtro">
        <label className="busca">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input id="busca-problema" type="search" placeholder="Procure pela mensagem que apareceu ou pelo que aconteceu" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <div className="probs-cats" role="group" aria-label="Filtrar por assunto">
          {cats.map((c) => (
            <button key={c} type="button" className={c === cat ? "on" : ""} onClick={() => setCat(c)} aria-pressed={c === cat}>
              {c === cat && <motion.span className="cat-fundo" layoutId="cat-fundo" transition={MOLA_UI} />}
              <span>{c}</span>
            </button>
          ))}
        </div>
      </div>
      <motion.ul className="probs-lista" layout>
        <AnimatePresence initial={false}>
          {lista.map((p) => {
            const on = aberto === p.titulo;
            return (
              <motion.li key={p.titulo} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: DUR.base, ease: EASE }} className={`prob ${on ? "on" : ""}`}>
                <button type="button" className="prob-cab" aria-expanded={on} onClick={() => setAberto(on ? null : p.titulo)}>
                  <span className="prob-cat">{p.cat}</span>
                  <span className="prob-tit">{p.titulo}</span>
                  <motion.span className="prob-seta" animate={{ rotate: on ? 45 : 0 }} transition={MOLA_UI} aria-hidden="true">+</motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {on && (
                    <motion.div className="prob-corpo" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
                      <div className="prob-dentro">
                        {p.msg && <p className="prob-msg"><span>Mensagem</span>{p.msg}</p>}
                        <p className="prob-causa"><b>Por que acontece:</b> {p.causa}</p>
                        <ol>{p.passos.map((x, i) => <li key={i}>{x}</li>)}</ol>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </motion.ul>
      {lista.length === 0 && <p className="probs-vazio">Nada encontrado para “{busca}”. Tente outra palavra, como “QR”, “senha” ou “imprimir”.</p>}
    </div>
  );
}

/* ---------- sumário com destaque da seção atual ---------- */
function useSecaoAtual() {
  const [atual, setAtual] = useState(SUMARIO[0][0]);
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-secao]"));
    const io = new IntersectionObserver((ents) => {
      const vis = ents.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (vis[0]) setAtual(vis[0].target.id);
    }, { rootMargin: "-30% 0px -60% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return atual;
}

function Sumario({ atual }: { atual: string }) {
  return (
    <nav className="sumario" aria-label="Sumário do manual">
      <span className="sum-tit">Neste manual</span>
      <ol>
        {SUMARIO.map(([id, t]) => (
          <li key={id}>
            <a href={`#${id}`} className={id === atual ? "on" : ""} aria-current={id === atual ? "true" : undefined}>
              {id === atual && <motion.span className="sum-marca" layoutId="sum-marca" transition={MOLA_UI} />}
              {t}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function App() {
  const atual = useSecaoAtual();
  const { scrollYProgress } = useScroll();
  const progresso = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  return (
    <MotionConfig reducedMotion="user">
      <a className="pular" href="#antes">Pular para o conteúdo</a>
      <Nav inicio="/" links={[["/", "Início"], ["#entrar", "Primeiro acesso"], ["#sem-internet", "Sem internet"], ["#problemas", "Problemas"]]} />
      <motion.div className="m-progresso" style={{ scaleX: progresso }} aria-hidden="true" />

      <header className="m-topo">
        <div className="m-topo-cena"><Nascer cx={680} altura={-30} /></div>
        <div className="m-topo-inner">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: 0.2 }}>
            <a className="m-voltar" href="/">← Voltar para o início</a>
            <h1>Manual de uso</h1>
            <p className="m-lead">Do convite ao primeiro visitante assinando no celular, o que fazer quando a internet cai e a solução para os problemas mais comuns.</p>
            <ul className="m-fatos">
              {["Nada para instalar", "Chrome ou Edge", "Funciona com a internet oscilando", "Celular do visitante com internet"].map((t, i) => (
                <motion.li key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * CASCATA, duration: DUR.base, ease: EASE }}>{t}</motion.li>
              ))}
            </ul>
          </motion.div>
        </div>
      </header>

      <div className="m-corpo">
        <aside className="m-lado"><Sumario atual={atual} /></aside>
        <main className="m-conteudo">
          <Secao id="antes" titulo="Antes de começar" intro="O sistema abre no navegador. Não há programa para instalar no computador nem aplicativo no celular.">
            <Surge className="req-tabela">
              <table className="stack">
                <thead><tr><th>Item</th><th>O que precisa</th><th>Observação</th></tr></thead>
                <tbody>
                  {[
                    ["Computador", "Chrome ou Edge atualizado", "Windows, Mac ou Linux: qualquer computador da recepção"],
                    ["Internet", "Na recepção", "Se cair, os atendimentos continuam e sobem depois"],
                    ["Celular", "Qualquer um com câmera, navegador e internet", "Do visitante, com 4G ou Wi-Fi. Não instala nada"],
                    ["Impressora", "Opcional", "Para a ficha em papel quando o visitante não tem celular"],
                    ["Acesso", "Convite do administrador", "Cada pessoa entra com o próprio e-mail e senha"],
                  ].map(([a, b, c]) => <tr key={a}><td data-l="Item"><b>{a}</b></td><td data-l="O que precisa">{b}</td><td data-l="Observação">{c}</td></tr>)}
                </tbody>
              </table>
            </Surge>
            <Aviso tipo="info" titulo="Computador da rede do governo?">Como não há instalador, as regras que bloqueiam programas não atrapalham. Se mesmo assim a página não abrir, peça ao suporte de TI para liberar o endereço do sistema.</Aviso>
          </Secao>

          <Secao id="entrar" titulo="Primeiro acesso" intro="Ninguém se cadastra sozinho: o administrador convida cada pessoa pelo e-mail.">
            <Passo n={1} titulo="Abra o convite">
              <p>Chega um e-mail com o assunto de convite do Sistema Protocolo. Clique no link dele. Se não achar, procure no spam.</p>
            </Passo>
            <Passo n={2} titulo="Crie a sua senha">
              <p>O link abre a tela <b>Crie sua senha</b>. Escolha uma senha com 8 caracteres ou mais e repita no segundo campo. Ela é pessoal: não compartilhe com colegas.</p>
            </Passo>
            <Passo n={3} titulo="Salve o endereço">
              <p>Depois de entrar, salve a página nos favoritos (<Kbd>Ctrl</Kbd> + <Kbd>D</Kbd>). Nas próximas vezes é só abrir o favorito: o navegador continua conectado.</p>
              <div className="passo-cta"><BotaoEntrar href={APP} /></div>
              <Selo claro />
            </Passo>
          </Secao>

          <Secao id="teste" titulo="Primeiro atendimento" intro="Faça um atendimento de teste do começo ao fim antes de receber o primeiro visitante. Marque cada passo conforme fizer.">
            <Surge><Checklist /></Surge>
          </Secao>

          <Secao id="sem-internet" titulo="Quando a internet cai" intro="A recepção continua atendendo. O que precisa da internet espera, e sobe sozinho quando ela volta.">
            <Passo n={1} titulo="Continue registrando">
              <p>Os atendimentos ficam guardados no próprio navegador. O botão da nuvem, na barra lateral, mostra <b>Na fila</b> com a quantidade de itens esperando.</p>
            </Passo>
            <Passo n={2} titulo="Use a ficha em papel para assinar">
              <p>O QR precisa de internet. Sem ela, clique em <b>Imprimir ficha</b>, peça a assinatura no papel e depois use <b>Anexar</b> no detalhe do atendimento. O anexo também fica guardado e sobe depois.</p>
            </Passo>
            <Passo n={3} titulo="Deixe a fila esvaziar">
              <p>Quando a conexão volta, tudo sobe sozinho e o botão volta para <b>Na nuvem</b>. Pode fechar o navegador no meio: os itens continuam guardados neste computador.</p>
              <Aviso tipo="atencao" titulo="Enquanto houver itens Na fila">Use o mesmo computador e o mesmo navegador, não limpe os dados de navegação e não use janela anônima. Os itens só existem ali até subirem.</Aviso>
            </Passo>
          </Secao>

          <Secao id="acessos" titulo="Permissões e usuários" intro="Cada pessoa tem uma permissão. O administrador convida, muda e remove pela tela Usuários.">
            <Surge className="req-tabela">
              <table className="stack">
                <thead><tr><th>Permissão</th><th>Pode</th><th>Não pode</th></tr></thead>
                <tbody>
                  {[
                    ["Recepção", "Registrar atendimentos, gerar QR, imprimir, anexar e excluir", "Gerenciar usuários e ver o log de acessos"],
                    ["Somente leitura", "Consultar o histórico e o painel, ver assinaturas, exportar e imprimir", "Registrar, anexar ou excluir"],
                    ["Administrador", "Tudo da recepção, mais convidar e remover pessoas e ver o log de acessos", "—"],
                  ].map(([a, b, c]) => <tr key={a}><td data-l="Permissão"><b>{a}</b></td><td data-l="Pode">{b}</td><td data-l="Não pode">{c}</td></tr>)}
                </tbody>
              </table>
            </Surge>
            <Aviso tipo="ok" titulo="Quem viu o quê">Cada vez que alguém abre uma assinatura, imprime ou exporta, isso fica registrado. O administrador acompanha pela tela Acessos.</Aviso>
          </Secao>

          <Secao id="imprimir" titulo="Imprimir a ficha" intro="A ficha abre na janela de impressão do próprio navegador.">
            <Passo n={1} titulo="Escolha a impressora">
              <p>Clique em <b>Imprimir ficha</b> (ou <Kbd>Ctrl</Kbd> + <Kbd>P</Kbd> na tela Atender). Na janela que abre, escolha a impressora e clique em <b>Imprimir</b>.</p>
            </Passo>
            <Passo n={2} titulo="Tire o cabeçalho do navegador">
              <p>Se a folha sair com data e endereço no topo, abra <b>Mais configurações</b> e desmarque <b>Cabeçalhos e rodapés</b>. O navegador lembra dessa escolha.</p>
            </Passo>
          </Secao>

          <Secao id="antigo" titulo="Vindo do programa antigo" intro="Quem usava o Sistema Protocolo instalado no Windows (versão 0.2 ou anterior).">
            <Passo n={1} titulo="Deixe o programa antigo enviar tudo">
              <p>A partir da versão 0.2, o programa envia para a nuvem todos os atendimentos e assinaturas, inclusive os antigos. Abra-o uma última vez com internet e espere o botão <b>Nuvem</b> da barra lateral ficar verde, sem itens pendentes: assim nada fica só no computador.</p>
              <Aviso tipo="atencao" titulo="A nuvem nunca foi conectada no programa?">Ela precisa do endereço da API e do token do computador. Peça ao responsável pelo sistema para conectar (barra lateral → <b>Nuvem</b>) antes de desinstalar. Se o programa for da versão 0.1, atualize para a 0.2 primeiro.</Aviso>
            </Passo>
            <Passo n={2} titulo="Passe a usar o site">
              <p>Os atendimentos antigos aparecem no Histórico do site, com as assinaturas. Depois de conferir, desinstale o programa em <b>Configurações</b> → <b>Aplicativos</b> → <b>Aplicativos instalados</b>.</p>
            </Passo>
          </Secao>

          <Secao id="problemas" titulo="Resolver problemas" intro="Procure pela mensagem que apareceu na tela ou escolha o assunto. Cada item traz a causa e o que fazer.">
            <Problemas />
            <Surge className="ajuda">
              <h3>Ainda não resolveu?</h3>
              <p>Anote a mensagem exata que aparece, em que tela e o que você estava fazendo, e fale com o responsável pelo sistema na URE Leste 3. Problemas no programa também podem ser registrados no <a href="https://github.com/qzsousa/sistema-protocolo/issues" target="_blank" rel="noopener">GitHub do projeto</a>, sem dados de visitantes.</p>
            </Surge>
          </Secao>
        </main>
      </div>
      <Rodape />
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
