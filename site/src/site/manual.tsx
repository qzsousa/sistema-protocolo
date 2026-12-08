import { StrictMode, useEffect, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import { Nascer, BotaoSol, EASE, DUR, MOLA_UI, CASCATA } from "../ui";
import { Nav, Rodape, Selo, useRelease } from "./comum";
import "../tokens.css";
import "./site.css";
import "./manual.css";

const PROGRAMA = "%LOCALAPPDATA%\\Programs\\sistema-protocolo";
const DADOS = "%APPDATA%\\sistema-protocolo";

const SUMARIO: [string, string][] = [
  ["antes", "Antes de começar"],
  ["baixar", "Baixar o instalador"],
  ["instalar", "Instalar"],
  ["firewall", "Liberar no firewall"],
  ["celular", "Conectar o celular"],
  ["teste", "Primeiro atendimento"],
  ["atualizar", "Atualizar"],
  ["backup", "Backup e troca de PC"],
  ["desinstalar", "Desinstalar"],
  ["problemas", "Resolver problemas"],
];

/* ---------- utilidades ---------- */
const Surge = ({ children, atraso = 0, className = "" }: { children: ReactNode; atraso?: number; className?: string }) => (
  <motion.div className={className} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: DUR.lento, ease: EASE, delay: atraso }}>{children}</motion.div>
);

function Caminho({ valor, rotulo }: { valor: string; rotulo?: string }) {
  const [ok, setOk] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1800); } catch { /* sem permissão: o texto continua visível */ }
  };
  return (
    <div className="caminho">
      {rotulo && <span className="caminho-rot">{rotulo}</span>}
      <code>{valor}</code>
      <button type="button" onClick={copiar} aria-label={`Copiar ${valor}`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={ok ? "ok" : "c"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>{ok ? "Copiado" : "Copiar"}</motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

const Kbd = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;

function Aviso({ tipo = "info", titulo, children }: { tipo?: "info" | "atencao" | "ok"; titulo: string; children: ReactNode }) {
  return <div className={`aviso ${tipo}`}><strong>{titulo}</strong><div>{children}</div></div>;
}

function Passo({ n, titulo, children, figura }: { n: number; titulo: string; children: ReactNode; figura?: ReactNode }) {
  return (
    <Surge className={`passo ${figura ? "com-fig" : ""}`}>
      <div className="passo-txt">
        <div className="passo-tit"><span className="passo-num">{n}</span><h3>{titulo}</h3></div>
        <div className="passo-corpo">{children}</div>
      </div>
      {figura && <div className="passo-fig">{figura}</div>}
    </Surge>
  );
}

function Secao({ id, titulo, intro, children }: { id: string; titulo: string; intro?: ReactNode; children: ReactNode }) {
  const i = SUMARIO.findIndex(([x]) => x === id);
  return (
    <section id={id} className="m-secao" data-secao>
      <Surge className="m-head">
        <span className="m-etapa">{i + 1 < 10 ? `Parte ${i + 1}` : "Ajuda"}</span>
        <h2>{titulo}</h2>
        {intro && <p>{intro}</p>}
      </Surge>
      {children}
    </section>
  );
}

/* ---------- ilustrações ---------- */
function Downloads({ bloqueado = false }: { bloqueado?: boolean }) {
  return (
    <div className="mock mock-dl" aria-hidden="true">
      <div className="mock-bar"><span>Downloads</span><i>···</i></div>
      {bloqueado ? (
        <div className="dl-item alerta">
          <div className="dl-ico warn">!</div>
          <div><b>Sistema-Protocolo-Setup.exe</b><span>não é baixado com frequência. Verifique se você confia nele antes de abrir.</span></div>
          <div className="dl-menu"><span className="hl">Manter</span><span>Excluir</span></div>
        </div>
      ) : (
        <div className="dl-item">
          <div className="dl-ico"><img src="./img/icon.svg" alt="" /></div>
          <div><b>Sistema-Protocolo-Setup.exe</b><span className="hl-link">Abrir arquivo</span></div>
        </div>
      )}
    </div>
  );
}

function SmartScreen() {
  const [fase, setFase] = useState(0); // 0 aviso, 1 detalhes, 2 executando
  return (
    <div className="mock mock-ss">
      <div className="ss-azul">
        <h4>O Windows protegeu o computador</h4>
        <p>O Microsoft Defender SmartScreen impediu a inicialização de um aplicativo não reconhecido. A execução desse aplicativo pode pôr o computador em risco.</p>
        <AnimatePresence initial={false}>
          {fase >= 1 && (
            <motion.dl initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: DUR.base, ease: EASE }}>
              <dt>Aplicativo:</dt><dd>Sistema-Protocolo-Setup.exe</dd>
              <dt>Fornecedor:</dt><dd>Fornecedor desconhecido</dd>
            </motion.dl>
          )}
        </AnimatePresence>
        {fase === 0 && <button type="button" className="ss-mais" onClick={() => setFase(1)}>Mais informações</button>}
        <div className="ss-acoes">
          {fase >= 1 && <motion.button type="button" className="ss-exec" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={MOLA_UI} onClick={() => setFase(2)}>Executar assim mesmo</motion.button>}
          <button type="button" className="ss-nao" onClick={() => setFase(0)}>Não executar</button>
        </div>
        <AnimatePresence>
          {fase === 2 && (
            <motion.div className="ss-feito" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <span>✓</span>Pronto: a instalação começou.
              <button type="button" onClick={() => setFase(0)}>Ver de novo</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <p className="mock-dica">{fase === 0 ? "Experimente: clique em Mais informações." : fase === 1 ? "Agora clique em Executar assim mesmo." : "É só isso. O aviso não volta nas próximas vezes."}</p>
    </div>
  );
}

function Instalando() {
  return (
    <div className="mock mock-inst" aria-hidden="true">
      <div className="mock-bar"><img src="./img/icon.svg" alt="" /><span>Instalação do Sistema Protocolo</span></div>
      <div className="inst-corpo">
        <p>Instalando, aguarde...</p>
        <div className="inst-trilho"><motion.i initial={{ width: "4%" }} whileInView={{ width: "100%" }} viewport={{ once: true }} transition={{ duration: 2.6, ease: "easeInOut" }} /></div>
      </div>
      <motion.div className="inst-atalho" initial={{ opacity: 0, scale: 0.6 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ ...MOLA_UI, delay: 2.8 }}>
        <img src="./img/icon.svg" alt="" /><span>Sistema Protocolo</span>
      </motion.div>
    </div>
  );
}

function Firewall() {
  const [priv, setPriv] = useState(true);
  const [pub, setPub] = useState(false);
  const [feito, setFeito] = useState(false);
  return (
    <div className="mock mock-fw">
      <div className="mock-bar"><span>Alerta de Segurança do Windows</span><i>✕</i></div>
      <div className="fw-corpo">
        <div className="fw-topo"><div className="fw-escudo" aria-hidden="true" /><h4>O Firewall do Windows Defender bloqueou alguns recursos deste aplicativo</h4></div>
        <dl><dt>Nome:</dt><dd>Sistema Protocolo</dd><dt>Editor:</dt><dd>Desconhecido</dd><dt>Caminho:</dt><dd>C:\Users\…\sistema-protocolo\Sistema Protocolo.exe</dd></dl>
        <p>Permitir que Sistema Protocolo se comunique nestas redes:</p>
        <label className={`fw-op ${priv ? "on" : ""}`}><input type="checkbox" checked={priv} onChange={(e) => { setPriv(e.target.checked); setFeito(false); }} />Redes privadas, como as de casa ou do trabalho</label>
        <label className={`fw-op ${pub ? "on" : ""}`}><input type="checkbox" checked={pub} onChange={(e) => { setPub(e.target.checked); setFeito(false); }} />Redes públicas, como as de aeroportos e cafés</label>
        <div className="fw-acoes"><button type="button" className="fw-permitir" onClick={() => setFeito(true)}>Permitir acesso</button><button type="button" onClick={() => setFeito(false)}>Cancelar</button></div>
      </div>
      <p className={`mock-dica ${feito && !priv ? "erro" : ""}`}>
        {!feito ? "Deixe marcada a opção Redes privadas e clique em Permitir acesso." : priv ? "Certo. O celular já consegue falar com o computador." : "Sem Redes privadas marcada, o celular não consegue abrir o QR."}
      </p>
    </div>
  );
}

function EscolherRede() {
  const ops = [
    { nome: "Wi-Fi", ip: "192.168.0.25", certo: true, nota: "Rede do Wi-Fi da recepção" },
    { nome: "vEthernet (WSL)", ip: "172.20.48.1", certo: false, nota: "Rede virtual, o celular não enxerga" },
    { nome: "localhost", ip: "127.0.0.1", certo: false, nota: "Só funciona no próprio computador" },
  ];
  const [sel, setSel] = useState(0);
  return (
    <div className="mock mock-rede">
      <div className="rede-barra"><i className="ponto" /><span className="rede-rot">Rede usada no QR</span><b>{ops[sel].nome} · {ops[sel].ip}</b></div>
      <ul className="rede-lista" role="listbox" aria-label="Exemplo de redes">
        {ops.map((o, i) => (
          <li key={o.ip} role="option" aria-selected={i === sel}>
            <button type="button" onClick={() => setSel(i)} className={i === sel ? "on" : ""}>
              {i === sel && <motion.span className="rede-fundo" layoutId="rede-fundo" transition={MOLA_UI} />}
              <span className="rede-txt"><b>{o.nome} · {o.ip}</b><small>{o.nota}</small></span>
              <span className={`rede-marca ${o.certo ? "ok" : "nao"}`}>{o.certo ? "Use esta" : "Evite"}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TesteCelular() {
  return (
    <div className="mock-cel" aria-hidden="true">
      <div className="cel-moldura">
        <div className="cel-url"><span className="cel-nseg">Não seguro</span>192.168.0.25:3000</div>
        <div className="cel-pag">
          <div className="cel-cab">Assinatura de protocolo</div>
          <motion.p className="cel-erro" initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.4, duration: DUR.base }}>Link inválido.</motion.p>
        </div>
      </div>
      <motion.div className="cel-selo" initial={{ opacity: 0, scale: 0.8 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true }} transition={{ ...MOLA_UI, delay: 0.9 }}>A conexão funciona</motion.div>
    </div>
  );
}

/* ---------- checklist do primeiro atendimento ---------- */
const CHECK = [
  "Abra o Sistema Protocolo pelo atalho da Área de Trabalho.",
  "Na tela Atender, digite um CPF de teste (o seu, por exemplo) e preencha nome e telefone.",
  "Escolha um setor, escreva o motivo e aperte Ctrl + Enter para gerar o QR.",
  "Aponte a câmera do celular para o QR e toque no link que aparece.",
  "Assine com o dedo e toque em Enviar assinatura.",
  "Confira no computador: o atendimento aparece como Assinado no Histórico.",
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
  { cat: "Instalação", titulo: "O navegador bloqueou o download", msg: "Sistema-Protocolo-Setup.exe não é baixado com frequência", causa: "O Edge e o Chrome desconfiam de programas novos que ainda têm poucos downloads.",
    passos: ["Abra a lista de downloads do navegador (Ctrl + J).", "No Edge, passe o mouse sobre o arquivo, clique nos três pontos e em Manter. Depois, em Mostrar mais, clique em Manter mesmo assim.", "No Chrome, clique em Manter arquivo perigoso (ou na seta ao lado do aviso) e confirme."] },
  { cat: "Instalação", titulo: "O aviso azul não mostra o botão Executar assim mesmo", msg: "O Windows protegeu o computador", causa: "O botão só aparece depois de clicar em Mais informações. Em computadores da rede do governo, a TI pode ter bloqueado programas não reconhecidos.",
    passos: ["Clique no texto Mais informações, logo abaixo da mensagem.", "Se mesmo assim só aparecer Não executar, a política do computador não permite. Peça ao suporte de TI para liberar o Sistema-Protocolo-Setup.exe."] },
  { cat: "Instalação", titulo: "O antivírus apagou o instalador ou o programa", causa: "Programas sem assinatura digital paga às vezes são colocados em quarentena por engano.",
    passos: ["Abra Segurança do Windows e vá em Proteção contra vírus e ameaças.", "Clique em Histórico de proteção, encontre o item do Sistema Protocolo e escolha Restaurar (ou Permitir no dispositivo).", "Se usar outro antivírus, procure a área de Quarentena dele. Na dúvida, chame a TI.", "Baixe o instalador de novo, sempre por esta página ou pelo GitHub oficial."] },
  { cat: "Instalação", titulo: "Cliquei no instalador e nada aconteceu", causa: "A instalação é automática e rápida: não há janelas de perguntas. Às vezes ela já terminou, ou o instalador já está rodando em segundo plano.",
    passos: ["Espere uns 30 segundos e procure o atalho Sistema Protocolo na Área de Trabalho ou no Menu Iniciar.", "Se aparecer a mensagem de que o instalador já está em execução, aguarde ele terminar.", "Se nada aparecer, reinicie o computador e abra o instalador de novo."] },
  { cat: "Abrir o sistema", titulo: "O sistema não abre ou fecha sozinho", causa: "Pode ser que ele já esteja aberto em outra janela, ou que as portas de rede 3000 a 3010 estejam ocupadas por outro programa.",
    passos: ["Olhe a barra de tarefas: se o ícone do Sistema Protocolo já estiver lá, clique nele.", "Feche todas as janelas do sistema e abra de novo pelo atalho.", "Reinicie o computador. Isso libera as portas de rede.", "Se continuar, reinstale: seus atendimentos não são apagados ao reinstalar."] },
  { cat: "Abrir o sistema", titulo: "Abri o sistema duas vezes", causa: "Cada janela aberta liga o seu próprio servidor. O QR gerado numa janela só funciona enquanto ela estiver aberta.",
    passos: ["Feche as duas janelas.", "Abra só uma vez pelo atalho da Área de Trabalho."] },
  { cat: "Celular e QR", titulo: "O celular não abre a página do QR", msg: "Não foi possível conectar ao computador. Verifique o Wi-Fi.", causa: "O celular não está conseguindo chegar ao computador pela rede. É o problema mais comum e quase sempre é um destes cinco motivos.",
    passos: [
      <><b>Mesma rede:</b> o celular precisa estar no mesmo Wi-Fi do computador. Desligue os dados móveis para testar.</>,
      <><b>Rede certa no sistema:</b> na tela Atender, embaixo, confira a rede usada no QR. Escolha a que começa com 192.168 ou 10. e clique em atualizar se ela não aparecer.</>,
      <><b>Firewall:</b> o Sistema Protocolo precisa estar liberado em Redes privadas. Veja a parte 4 deste manual.</>,
      <><b>Perfil da rede:</b> se o Windows marcou o Wi-Fi como rede pública, mude para privada em Configurações, Rede e Internet, Wi-Fi, propriedades da rede, Tipo de perfil de rede.</>,
      <><b>Wi-Fi de visitantes:</b> redes de convidados costumam isolar os aparelhos. Use a rede interna da recepção ou peça à TI para liberar.</>,
    ] },
  { cat: "Celular e QR", titulo: "A câmera não reconhece o QR", causa: "Reflexo, brilho baixo da tela ou câmera muito perto ou muito longe.",
    passos: ["Aumente o brilho da tela do computador e afaste o celular até o QR caber inteiro na câmera.", "Em celulares Android antigos, use o Google Lens ou um app leitor de QR.", "Sem leitura? Clique em Copiar link abaixo do QR e envie o link ao visitante por mensagem."] },
  { cat: "Celular e QR", titulo: "O QR expirou", msg: "Este QR code expirou.", causa: "Por segurança, cada QR vale por 5 minutos.",
    passos: ["No computador, clique em Gerar novo QR no lugar do código.", "Se a janela já foi fechada, abra o atendimento no Histórico e gere o QR por lá."] },
  { cat: "Celular e QR", titulo: "Aparece que o atendimento já foi assinado", msg: "Este atendimento já foi assinado", causa: "O visitante abriu um QR antigo de um atendimento que já está concluído.",
    passos: ["Nada a fazer: a assinatura já está guardada.", "Para uma nova visita da mesma pessoa, crie um novo atendimento pelo CPF."] },
  { cat: "Celular e QR", titulo: "Sessão inválida ou link inválido", msg: "Sessão inválida ou expirada. / Link inválido.", causa: "O link foi copiado pela metade, o sistema foi fechado e aberto de novo, ou o QR é de outra janela.",
    passos: ["Gere um novo QR no computador.", "Se você só digitou o endereço para testar a conexão, Link inválido é o esperado: significa que a rede funciona."] },
  { cat: "Celular e QR", titulo: "A assinatura não chega ao computador", msg: "Sem conexão com o computador. Tente novamente.", causa: "O Wi-Fi do celular caiu ou trocou de rede na hora de enviar.",
    passos: ["Confira o Wi-Fi do celular e toque em Enviar assinatura de novo.", "Se não der, deixe para depois: o atendimento fica como Pendente e pode ser assinado mais tarde pelo Histórico."] },
  { cat: "Celular e QR", titulo: "A lista de redes está vazia", causa: "O computador não está conectado a nenhuma rede, ou conectou depois que o sistema abriu.",
    passos: ["Conecte o computador ao Wi-Fi ou ao cabo de rede.", "Na tela Atender, clique no botão de atualizar ao lado da lista de redes."] },
  { cat: "Impressão", titulo: "A ficha não imprime direto", msg: "Não foi possível imprimir direto (…). A ficha foi aberta no leitor de PDF", causa: "Alguns drivers de impressora (Epson, por exemplo) recusam a impressão direta.",
    passos: ["A ficha abre sozinha no leitor de PDF. Aperte Ctrl + P e imprima por lá.", "Se a impressora não aparece em nenhum programa, instale o driver dela pelo site do fabricante."] },
  { cat: "Impressão", titulo: "O visitante não tem celular", causa: "Nem todo mundo tem celular com câmera ou bateria.",
    passos: ["Clique em Imprimir ficha e peça a assinatura no papel.", "Depois, digitalize ou fotografe a ficha assinada e use Anexar no detalhe do atendimento.", "Formatos aceitos: PNG, JPG ou PDF. Outros formatos mostram Formato não suportado."] },
  { cat: "Dados", titulo: "Os atendimentos sumiram", causa: "Os dados ficam na conta do Windows de quem usa o sistema. Outro usuário do Windows vê uma lista vazia.",
    passos: ["Entre no Windows com o mesmo usuário de antes.", <>Confira se a pasta de dados existe: aperte <Kbd>Windows</Kbd> + <Kbd>R</Kbd>, cole <code>{DADOS}</code> e aperte Enter.</>, "Se você tem um backup, veja a parte 8 deste manual para restaurar."] },
];

function Problemas() {
  const [busca, setBusca] = useState("");
  const [cat, setCat] = useState("Todos");
  const [aberto, setAberto] = useState<string | null>(PROBLEMAS[6].titulo);
  const cats = ["Todos", ...Array.from(new Set(PROBLEMAS.map((p) => p.cat)))];
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const lista = useMemo(() => PROBLEMAS.filter((p) => (cat === "Todos" || p.cat === cat) && (!busca || norm(`${p.titulo} ${p.msg ?? ""} ${p.causa}`).includes(norm(busca)))), [busca, cat]);
  return (
    <div className="probs">
      <div className="probs-filtro">
        <label className="busca">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input id="busca-problema" type="search" placeholder="Procure pela mensagem de erro ou pelo que aconteceu" value={busca} onChange={(e) => setBusca(e.target.value)} />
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
      {lista.length === 0 && <p className="probs-vazio">Nada encontrado para “{busca}”. Tente outra palavra, como “QR”, “Wi-Fi” ou “imprimir”.</p>}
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
  const r = useRelease();
  const atual = useSecaoAtual();
  const { scrollYProgress } = useScroll();
  const progresso = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });
  return (
    <MotionConfig reducedMotion="user">
      <a className="pular" href="#antes">Pular para o conteúdo</a>
      <Nav r={r} inicio="./index.html" links={[["./index.html", "Início"], ["#instalar", "Instalar"], ["#celular", "Celular"], ["#problemas", "Problemas"], ["./versoes.html", "Versões"]]} />
      <motion.div className="m-progresso" style={{ scaleX: progresso }} aria-hidden="true" />

      <header className="m-topo">
        <div className="m-topo-cena"><Nascer cx={680} altura={-30} /></div>
        <div className="m-topo-inner">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: DUR.lento, ease: EASE, delay: 0.2 }}>
            <a className="m-voltar" href="./index.html">← Voltar para o início</a>
            <h1>Manual de instalação</h1>
            <p className="m-lead">Do download ao primeiro visitante assinando no celular, com a solução para os problemas mais comuns. Leva uns 10 minutos.</p>
            <ul className="m-fatos">
              {["Windows 10 ou 11 (64 bits)", "Cerca de 320 MB livres", "Não precisa de administrador", "Funciona sem internet"].map((t, i) => (
                <motion.li key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * CASCATA, duration: DUR.base, ease: EASE }}>{t}</motion.li>
              ))}
            </ul>
          </motion.div>
        </div>
      </header>

      <div className="m-corpo">
        <aside className="m-lado"><Sumario atual={atual} /></aside>
        <main className="m-conteudo">
          <Secao id="antes" titulo="Antes de começar" intro="Confira se a recepção tem o que o sistema precisa. O celular não precisa instalar nada.">
            <Surge className="req-tabela">
              <table className="stack">
                <thead><tr><th>Item</th><th>O que precisa</th><th>Observação</th></tr></thead>
                <tbody>
                  {[
                    ["Computador", "Windows 10 ou 11, 64 bits", "O mesmo da recepção, onde os visitantes são atendidos"],
                    ["Espaço", "Cerca de 320 MB", "Mais o espaço das assinaturas, que são pequenas"],
                    ["Rede", "Wi-Fi ou cabo, na mesma rede do celular", "Internet só é necessária para baixar o instalador"],
                    ["Celular", "Qualquer um com câmera e navegador", "Android ou iPhone, sem instalar aplicativo"],
                    ["Impressora", "Opcional", "Para imprimir a ficha quando o visitante não tem celular"],
                    ["Permissões", "Usuário comum do Windows", "Só a liberação no firewall pode pedir senha de administrador"],
                  ].map(([a, b, c]) => <tr key={a}><td data-l="Item"><b>{a}</b></td><td data-l="O que precisa">{b}</td><td data-l="Observação">{c}</td></tr>)}
                </tbody>
              </table>
            </Surge>
            <Aviso tipo="info" titulo="Computador da rede do governo?">Se o computador é gerenciado pela TI, pode ser que downloads e programas novos sejam bloqueados. Nesse caso, mostre este manual ao suporte: ele traz tudo o que precisa ser liberado.</Aviso>
          </Secao>

          <Secao id="baixar" titulo="Baixar o instalador">
            <Passo n={1} titulo="Clique no botão de download" figura={<Downloads />}>
              <p>O botão abaixo sempre baixa a versão mais recente. O arquivo se chama <code>Sistema-Protocolo-Setup.exe</code> e tem cerca de {r.tamanho}.</p>
              <div className="passo-cta"><BotaoSol href={r.href} versao={r.versao} tamanho={r.tamanho} /></div>
              <Selo r={r} claro />
            </Passo>
            <Passo n={2} titulo="Se o navegador reclamar, mantenha o arquivo" figura={<Downloads bloqueado />}>
              <p>Programas novos ainda têm poucos downloads, então o navegador pode mostrar que o arquivo <i>não é baixado com frequência</i>. Isso não quer dizer que ele seja perigoso.</p>
              <ul>
                <li><b>Edge:</b> abra os downloads (<Kbd>Ctrl</Kbd> + <Kbd>J</Kbd>), clique nos três pontos ao lado do arquivo, depois em <b>Manter</b> e em <b>Manter mesmo assim</b>.</li>
                <li><b>Chrome:</b> clique em <b>Manter arquivo perigoso</b> e confirme.</li>
              </ul>
              <p>Só baixe por esta página ou pelo <a href="https://github.com/qzsousa/sistema-protocolo/releases" target="_blank" rel="noopener">GitHub oficial do projeto</a>.</p>
            </Passo>
          </Secao>

          <Secao id="instalar" titulo="Instalar" intro="A instalação é automática: não tem telas de próximo, próximo, concluir.">
            <Passo n={1} titulo="Abra o arquivo baixado">
              <p>Clique em <b>Abrir arquivo</b> na lista de downloads, ou dê dois cliques em <code>Sistema-Protocolo-Setup.exe</code> na pasta Downloads.</p>
            </Passo>
            <Passo n={2} titulo="Passe pelo aviso azul do Windows" figura={<SmartScreen />}>
              <p>Como o instalador ainda não tem uma assinatura digital paga, o Windows mostra o aviso <i>O Windows protegeu o computador</i>.</p>
              <ol className="mini">
                <li>Clique em <b>Mais informações</b>.</li>
                <li>Clique em <b>Executar assim mesmo</b>.</li>
              </ol>
              <p>Se o botão não aparecer, o computador tem uma regra da TI. Veja <a href="#problemas">Resolver problemas</a>.</p>
            </Passo>
            <Passo n={3} titulo="Espere alguns segundos" figura={<Instalando />}>
              <p>Uma janela pequena mostra o progresso. Quando termina, o sistema abre sozinho e cria o atalho <b>Sistema Protocolo</b> na Área de Trabalho e no Menu Iniciar.</p>
              <p>O programa fica nesta pasta, só para o seu usuário do Windows:</p>
              <Caminho valor={PROGRAMA} />
            </Passo>
          </Secao>

          <Secao id="firewall" titulo="Liberar no firewall" intro="Na primeira vez que o sistema abre, o Windows pergunta se ele pode usar a rede. É essa liberação que deixa o celular falar com o computador.">
            <Passo n={1} titulo="Marque Redes privadas e permita" figura={<Firewall />}>
              <p>Na janela <i>Alerta de Segurança do Windows</i>:</p>
              <ol className="mini">
                <li>Deixe marcada a opção <b>Redes privadas</b>.</li>
                <li>Clique em <b>Permitir acesso</b>. O Windows pode pedir a senha de administrador.</li>
              </ol>
              <Aviso tipo="atencao" titulo="Clicou em Cancelar sem querer?">
                <p>Abra o <b>Painel de Controle</b>, vá em <b>Sistema e Segurança</b>, depois em <b>Firewall do Windows Defender</b> e em <b>Permitir um aplicativo ou recurso através do Firewall</b>. Clique em <b>Alterar configurações</b>, marque <b>Sistema Protocolo</b> na coluna <b>Privada</b> e clique em OK.</p>
                <p>Se ele não estiver na lista, use <b>Permitir outro aplicativo</b> e escolha o arquivo <code>Sistema Protocolo.exe</code> dentro da pasta do programa.</p>
              </Aviso>
            </Passo>
            <Passo n={2} titulo="Confira se o Wi-Fi está como rede privada">
              <p>Se o Windows marcou a rede como pública, a liberação acima não vale. Para conferir:</p>
              <ol className="mini">
                <li>Abra <b>Configurações</b> e vá em <b>Rede e Internet</b>.</li>
                <li>Clique em <b>Wi-Fi</b> (ou <b>Ethernet</b>, se for cabo) e depois no nome da rede.</li>
                <li>Em <b>Tipo de perfil de rede</b>, escolha <b>Rede privada</b>.</li>
              </ol>
            </Passo>
          </Secao>

          <Secao id="celular" titulo="Conectar o celular" intro="O celular abre uma página servida pelo próprio computador da recepção, pela rede local. Por isso os dois precisam estar na mesma rede.">
            <Passo n={1} titulo="Coloque o celular no mesmo Wi-Fi">
              <p>Conecte o celular ao mesmo Wi-Fi do computador. Dados móveis (4G ou 5G) não funcionam, porque a página não está na internet.</p>
              <Aviso tipo="atencao" titulo="Wi-Fi de visitantes">Redes de convidados costumam impedir que os aparelhos conversem entre si. Prefira a rede interna da recepção.</Aviso>
            </Passo>
            <Passo n={2} titulo="Escolha a rede certa no sistema" figura={<EscolherRede />}>
              <p>Na tela <b>Atender</b>, embaixo do formulário, fica a rede usada no QR. Escolha a do Wi-Fi ou do cabo, com endereço começando em <code>192.168.</code> ou <code>10.</code>.</p>
              <p>Evite redes com nomes como <i>vEthernet</i>, <i>VirtualBox</i>, <i>VPN</i> ou <i>localhost</i>. Se a rede não aparecer, clique no botão de atualizar ao lado da lista.</p>
            </Passo>
            <Passo n={3} titulo="Teste a conexão pelo celular" figura={<TesteCelular />}>
              <p>No navegador do celular, digite o endereço que aparece na lista de redes seguido de <code>:3000</code>, por exemplo <code>192.168.0.25:3000</code>.</p>
              <p>Se aparecer a página <b>Assinatura de protocolo</b> com a mensagem <b>Link inválido.</b>, está tudo certo: a mensagem só diz que você não usou um QR. Se a página não carregar, veja <a href="#problemas">Resolver problemas</a>.</p>
              <p>O navegador mostra <i>Não seguro</i> na barra de endereço porque a página vem da rede local, sem passar pela internet. Isso é normal neste caso.</p>
            </Passo>
          </Secao>

          <Secao id="teste" titulo="Primeiro atendimento" intro="Faça um atendimento de teste do começo ao fim antes de receber o primeiro visitante. Marque cada passo conforme fizer.">
            <Surge><Checklist /></Surge>
          </Secao>

          <Secao id="atualizar" titulo="Atualizar para uma versão nova" intro="As versões novas aparecem nesta página e no botão de download automaticamente.">
            <Passo n={1} titulo="Feche o sistema"><p>Feche a janela do Sistema Protocolo.</p></Passo>
            <Passo n={2} titulo="Baixe e abra o instalador novo">
              <p>Baixe pelo botão desta página e abra o arquivo, como na primeira instalação. Ele substitui a versão antiga.</p>
              <Aviso tipo="ok" titulo="Seus dados continuam">Os atendimentos e as assinaturas ficam numa pasta separada e não são apagados na atualização.</Aviso>
            </Passo>
          </Secao>

          <Secao id="backup" titulo="Backup e troca de computador" intro="Todos os atendimentos e assinaturas ficam numa única pasta. Copiar essa pasta é o backup.">
            <Caminho rotulo="Pasta de dados" valor={DADOS} />
            <Passo n={1} titulo="Fazer o backup">
              <ol className="mini">
                <li>Feche o Sistema Protocolo.</li>
                <li>Aperte <Kbd>Windows</Kbd> + <Kbd>R</Kbd>, cole o caminho acima e aperte Enter.</li>
                <li>Copie as pastas <code>data</code> e <code>assinaturas</code> para um pen drive ou para a nuvem da URE.</li>
              </ol>
              <p>Faça isso uma vez por semana, ou antes de qualquer formatação.</p>
            </Passo>
            <Passo n={2} titulo="Restaurar ou levar para outro computador">
              <ol className="mini">
                <li>Instale o sistema no computador novo e abra uma vez. Depois feche.</li>
                <li>Abra a pasta de dados do mesmo jeito (<Kbd>Windows</Kbd> + <Kbd>R</Kbd>).</li>
                <li>Cole as pastas <code>data</code> e <code>assinaturas</code> do backup, substituindo as que estiverem lá.</li>
                <li>Abra o sistema: o histórico volta completo.</li>
              </ol>
            </Passo>
            <Aviso tipo="atencao" titulo="Dados pessoais">A pasta tem nomes, CPFs, telefones e assinaturas de visitantes. Guarde o backup em local protegido e não envie por e-mail ou aplicativos de mensagem.</Aviso>
          </Secao>

          <Secao id="desinstalar" titulo="Desinstalar">
            <Passo n={1} titulo="Remova o programa">
              <p>Abra <b>Configurações</b>, vá em <b>Aplicativos</b> e depois em <b>Aplicativos instalados</b>. Procure <b>Sistema Protocolo</b>, clique nos três pontos e em <b>Desinstalar</b>.</p>
            </Passo>
            <Passo n={2} titulo="Apague os dados, se for o caso">
              <p>A desinstalação mantém os atendimentos, para o caso de reinstalar. Para apagar tudo de vez, faça um backup se precisar e depois exclua a pasta de dados:</p>
              <Caminho valor={DADOS} />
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
