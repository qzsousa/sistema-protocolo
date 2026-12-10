import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, LayoutGroup } from "motion/react";
import { validarCpf, mascaraCpf, mascaraTelefone } from "../comum/cpf";
import { SETORES, normalizarSetor, MOTIVO_MAX } from "../comum/setores";
import * as dados from "./dados";
import type { Atendimento, Sessao, Perfil, Assinatura } from "./dados";
import { QrPanel, SetorPicker, Toasts, useToasts, Icon, Kbd, Num, Modal, Confirmar, MOLA } from "./components";
import { SyncBotao, useFila } from "./Sync";
import { Painel } from "./Painel";
import { Impressao, baixarCsv, type Pedido } from "./Impressao";
import Usuarios from "./Usuarios";
import Acessos from "./Acessos";
import { useAtalhos, usePersistente, useRelogio } from "./hooks";

const mensagemErro = (e: unknown, padrao = "Erro inesperado") => (e as Error)?.message || padrao;

/** Troca de tela com motion. */
function Vista({ children }: { children: React.ReactNode }) {
  return (
    <motion.div className="vista" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}

function pedirNotificacao() {
  try { if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission(); } catch { /* ignore */ }
}

const POR_PAGINA = 100;
const MOTIVOS_PADRAO = ["Entrega de documentos", "Protocolo de requerimento", "Retirada de documentos", "Reunião agendada", "Solicitação de informações"];

const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const soDigitos = (s: string) => s.replace(/\D/g, "");
const iniciais = (n: string) => n.trim().split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function rotuloDia(chave: string) {
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (chave === diaLocal(hoje)) return "Hoje";
  if (chave === diaLocal(ontem)) return "Ontem";
  const [y, m, d] = chave.split("-").map(Number);
  return capitalizar(new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }));
}

function saudacao(h: number) { return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; }

type View = "atendimento" | "historico" | "painel" | "usuarios" | "acessos";
type Form = { nome: string; cpf: string; telefone: string; setor: string; motivo: string };
const FORM_VAZIO: Form = { nome: "", cpf: "", telefone: "", setor: "", motivo: "" };
type Erros = Partial<Record<keyof Form, string>>;
/** Cadastro de uma pessoa, montado a partir do histórico (CPF é a chave única). */
type Cadastro = { nome: string; cpf: string; telefone: string; visitas: Atendimento[] };
type Periodo = "" | "hoje" | "7" | "30";

function validarForm(f: Form): Erros {
  const e: Erros = {};
  if (!validarCpf(f.cpf)) e.cpf = "CPF inválido";
  if (!f.nome.trim()) e.nome = "Informe o nome";
  if (soDigitos(f.telefone).length < 10) e.telefone = "Telefone inválido";
  if (!normalizarSetor(f.setor)) e.setor = "Escolha um setor da lista";
  if (!f.motivo.trim()) e.motivo = "Descreva o motivo da visita";
  return e;
}

function AutoFechar({ ms, fechar }: { ms: number; fechar: () => void }) {
  useEffect(() => { const t = setTimeout(fechar, ms); return () => clearTimeout(t); }, [ms, fechar]);
  return <div className="auto-close"><i style={{ animationDuration: `${ms}ms` }} /><span>Fechando automaticamente…</span></div>;
}

export default function Recepcao({ perfil, sair }: { perfil: Perfil; sair: () => void }) {
  const podeGravar = perfil.papel !== "leitura";
  const admin = perfil.papel === "admin";
  const { toasts, toast } = useToasts();
  const agora = useRelogio(15000);
  const [tema, setTema] = usePersistente<"claro" | "escuro">("tema", "claro");
  const [view, setView] = useState<View>(podeGravar ? "atendimento" : "historico");

  const [lista, setLista] = useState<Atendimento[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [form, setForm] = usePersistente<Form>("rascunho", FORM_VAZIO);
  const [erros, setErros] = useState<Erros>({});
  const [enviando, setEnviando] = useState(false);
  const [novoId, setNovoId] = useState<string | null>(null);

  const [offline, setOffline] = useState(false);
  const [impressao, setImpressao] = useState<Pedido | null>(null);

  const [ativo, setAtivo] = useState<{ id: string; nome: string; sessao: Sessao; assinado: boolean; a: Atendimento } | null>(null);
  const ativoRef = useRef(ativo);
  ativoRef.current = ativo;

  const [detalhe, setDetalhe] = useState<Atendimento | null>(null);
  const [detalheImg, setDetalheImg] = useState<Assinatura | null | undefined>(undefined);
  const [detalheSessao, setDetalheSessao] = useState<Sessao | null>(null);
  const [anexo, setAnexo] = useState<{ a: Atendimento; arquivo: File; url: string } | null>(null);
  const [anexando, setAnexando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const anexoAlvo = useRef<Atendimento | null>(null);
  const [excluir, setExcluir] = useState<Atendimento | null>(null);
  const [ajuda, setAjuda] = useState(false);
  const fila = useFila();

  const [confirmando, setConfirmando] = useState(false);
  const [editando, setEditando] = useState(false);
  /** Visitante confirmado: o formulário (setor/motivo) aparece com os dados preenchidos. */
  const [confirmado, setConfirmado] = useState(false);
  const confirmouRef = useRef(false);
  const antesRef = useRef<{ nome: string; telefone: string } | null>(null);

  const [busca, setBusca] = useState("");
  const buscaDeferida = useDeferredValue(busca);
  const [filtroSetor, setFiltroSetor] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"" | "pendente" | "concluido">("");
  const [periodo, setPeriodo] = useState<Periodo>("");
  const [limite, setLimite] = useState(POR_PAGINA);

  const cpfRef = useRef<HTMLInputElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const formCardRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }); }, [view]);
  useEffect(() => { document.documentElement.dataset.theme = tema === "escuro" ? "dark" : "light"; }, [tema]);

  const focar = (el: { focus: () => void } | null | undefined) => setTimeout(() => el?.focus(), 30);

  const statusAnterior = useRef(new Map<string, string>());
  /** Assinaturas já avisadas (ou concluídas aqui mesmo, por anexo): nunca avisa duas vezes. */
  const avisados = useRef(new Set<string>());
  const cargaPedida = useRef(0);
  const cargaAplicada = useRef(0);

  const carregar = useCallback(async () => {
    const minha = ++cargaPedida.current;
    const r = await dados.listar();
    // Resposta atrasada: uma lista mais nova já está na tela.
    if (minha < cargaAplicada.current) return;
    cargaAplicada.current = minha;
    setOffline(r.offline);
    // Avisa assinaturas que chegaram por outro caminho (QR aberto no detalhe, outro computador...).
    const antes = statusAnterior.current;
    if (antes.size) {
      for (const a of r.lista) {
        if (a.status === "concluido" && antes.get(a.id) === "pendente" && ativoRef.current?.id !== a.id && !avisados.current.has(a.id)) {
          avisados.current.add(a.id);
          toast(`Assinatura de ${primeiroNome(a.nome)} recebida`, "ok");
        }
      }
    }
    statusAnterior.current = new Map(r.lista.map((a) => [a.id, a.status]));
    setLista(r.lista);
    setDetalhe((d) => {
      const novo = d && r.lista.find((x) => x.id === d.id);
      return d && novo && novo.status !== d.status ? { ...d, status: novo.status } : d;
    });
    setCarregado(true);
  }, [toast]);

  // Inicialização: lista, fila de envio, API acordada e atualização periódica.
  useEffect(() => {
    void carregar();
    const pararSync = dados.iniciarSincronizacao();
    const pararPing = dados.manterApiAcordada();
    const t = setInterval(() => void carregar(), 20_000);
    const foco = () => void carregar();
    window.addEventListener("focus", foco);
    return () => { pararSync(); pararPing(); clearInterval(t); window.removeEventListener("focus", foco); };
  }, [carregar]);

  // A fila terminou de subir: atualiza a lista.
  const filaVazia = fila.pendentes === 0;
  useEffect(() => { if (filaVazia) void carregar(); }, [filaVazia, carregar]);

  // QR na tela: pergunta à nuvem a cada 2 s até o celular assinar.
  const ativoId = ativo && !ativo.assinado ? ativo.id : null;
  useEffect(() => {
    if (!ativoId) return;
    let vivo = true;
    const t = setInterval(async () => {
      if ((await dados.statusNaNuvem(ativoId)) !== "concluido" || !vivo) return;
      // Com a API lenta, consultas se sobrepõem: só a primeira que vê "concluído" avisa.
      if (avisados.current.has(ativoId)) return;
      avisados.current.add(ativoId);
      const a = ativoRef.current;
      if (a && a.id === ativoId) setAtivo({ ...a, assinado: true });
      toast(a ? `Assinatura de ${primeiroNome(a.nome)} recebida` : "Assinatura recebida", "ok");
      if (!document.hasFocus() && "Notification" in window && Notification.permission === "granted") {
        try { new Notification("Assinatura recebida", { body: a?.nome ?? "Um atendimento foi assinado no celular." }); } catch { /* ignore */ }
      }
      void carregar();
    }, 2000);
    return () => { vivo = false; clearInterval(t); };
  }, [ativoId, carregar, toast]);

  // QR aberto no detalhe de um atendimento pendente.
  const detalheQrId = detalhe && detalheSessao ? detalhe.id : null;
  useEffect(() => {
    if (!detalheQrId) return;
    const t = setInterval(async () => {
      if ((await dados.statusNaNuvem(detalheQrId)) === "concluido") void carregar();
    }, 2000);
    return () => clearInterval(t);
  }, [detalheQrId, carregar]);

  // Recarrega imagem quando o atendimento em detalhe é concluído.
  useEffect(() => {
    if (detalhe?.status === "concluido") {
      setDetalheSessao(null);
      void dados.assinatura(detalhe.id).then(setDetalheImg);
    }
  }, [detalhe?.id, detalhe?.status]);

  // ---------- cadastros (CPF = chave única) ----------

  const cadastros = useMemo(() => {
    const m = new Map<string, Cadastro>();
    for (const a of lista) { // lista vem da mais recente para a mais antiga
      const k = soDigitos(a.cpf);
      const c = m.get(k);
      if (c) c.visitas.push(a);
      else m.set(k, { nome: a.nome, cpf: a.cpf, telefone: a.telefone, visitas: [a] });
    }
    return m;
  }, [lista]);

  const cpfDig = soDigitos(form.cpf);
  const cpfCompleto = cpfDig.length === 11;
  const cpfValido = cpfCompleto && validarCpf(cpfDig);
  const cadastro = cpfValido ? cadastros.get(cpfDig) ?? null : null;

  /** CPF cujos dados foram preenchidos automaticamente (para limpar se o CPF mudar para um novo). */
  const autoDe = useRef<string | null>(null);
  const montado = useRef(false);

  /** Abre a janela de confirmação com os dados da pessoa do CPF digitado. */
  const abrirConfirmacao = useCallback((editar = false) => {
    if (!cpfValido) { focar(cpfRef.current); return; }
    const c = cadastros.get(cpfDig);
    confirmouRef.current = false;
    antesRef.current = { nome: form.nome, telefone: form.telefone };
    setEditando(editar || !c);
    setConfirmando(true);
    setTimeout(() => (editar || !c ? nomeRef.current : document.getElementById("btn-confirmar"))?.focus(), 260);
  }, [cpfValido, cpfDig, cadastros, form.nome, form.telefone]);

  /** "Confirmar" na janela: valida nome/telefone e volta ao formulário já preenchido. */
  const confirmarVisitante = (fechar: () => void) => {
    const e: Erros = {};
    if (!form.nome.trim()) e.nome = "Informe o nome";
    if (soDigitos(form.telefone).length < 10) e.telefone = "Telefone inválido";
    setErros(e);
    if (Object.keys(e).length) {
      setEditando(true);
      const el = confirmRef.current;
      el?.classList.remove("shake"); void el?.offsetWidth; el?.classList.add("shake");
      return;
    }
    confirmouRef.current = true;
    setConfirmado(true);
    fechar();
    setTimeout(() => (normalizarSetor(form.setor) ? motivoRef.current : document.getElementById("setor"))?.focus(), 260);
  };

  /** "Cancelar" (ou Esc): descarta o CPF digitado e volta ao campo de CPF. */
  const fecharConfirmacao = () => {
    setConfirmando(false);
    if (confirmouRef.current) return;
    if (confirmado) { // cancelou a edição de um visitante já confirmado: desfaz as mudanças
      const a = antesRef.current;
      if (a) setForm((f) => ({ ...f, nome: a.nome, telefone: a.telefone }));
      setErros({});
      return;
    }
    autoDe.current = null;
    setForm((f) => ({ ...f, cpf: "", nome: "", telefone: "" }));
    setErros({});
    focar(cpfRef.current);
  };

  // Ao completar um CPF válido: puxa o cadastro (se existir) e abre a confirmação.
  useEffect(() => {
    const inicial = !montado.current;
    if (carregado) montado.current = true;
    if (!carregado || !cpfValido) { if (!cpfValido) { setConfirmando(false); setConfirmado(false); } return; }
    const c = cadastros.get(cpfDig);
    if (c) {
      if (autoDe.current !== cpfDig) {
        setForm((f) => ({ ...f, nome: c.nome, telefone: c.telefone }));
        autoDe.current = cpfDig;
      }
    } else if (autoDe.current) {
      setForm((f) => ({ ...f, nome: "", telefone: "" }));
      autoDe.current = null;
    }
    setErros({});
    if (inicial) {
      // rascunho restaurado com os dados completos: volta direto ao formulário
      const f = form;
      if (f.nome.trim() && soDigitos(f.telefone).length >= 10) setConfirmado(true);
      else abrirConfirmacao();
    } else {
      setConfirmado(false);
      abrirConfirmacao();
    }
  }, [cpfDig, cpfValido, carregado]); // eslint-disable-line react-hooks/exhaustive-deps

  const setoresFrequentes = useMemo(() => {
    const lim = Date.now() - 30 * 864e5;
    const c = new Map<string, number>();
    for (const a of lista) if (a.setor && new Date(a.created_at).getTime() >= lim) c.set(a.setor, (c.get(a.setor) ?? 0) + 1);
    return [...c].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s]) => s);
  }, [lista]);

  const motivosRapidos = useMemo(() => {
    const setor = normalizarSetor(form.setor);
    const c = new Map<string, { txt: string; n: number }>();
    for (const a of lista) {
      if (setor && a.setor !== setor) continue;
      const txt = (a.motivo ?? "").trim();
      if (!txt || txt.length > 60) continue;
      const k = txt.toLowerCase();
      const v = c.get(k);
      c.set(k, { txt: v?.txt ?? txt, n: (v?.n ?? 0) + 1 });
    }
    const doHistorico = [...c.values()].sort((a, b) => b.n - a.n).map((x) => x.txt);
    const vistos = new Set<string>();
    return [...doHistorico, ...MOTIVOS_PADRAO].filter((m) => {
      const k = m.toLowerCase();
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    }).slice(0, 5);
  }, [lista, form.setor]);

  // ---------- ações ----------

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (erros[k]) setErros((e) => ({ ...e, [k]: undefined }));
  };

  const novoAtendimento = () => {
    setConfirmando(false);
    setConfirmado(false);
    setForm(FORM_VAZIO);
    setErros({});
    autoDe.current = null;
    setView("atendimento");
    focar(cpfRef.current);
  };

  const repetirVisita = (a: Atendimento) => {
    setForm((f) => ({ ...f, setor: a.setor ?? "", motivo: a.motivo ?? "" }));
    setErros((e) => ({ ...e, setor: undefined, motivo: undefined }));
    focar(motivoRef.current);
  };

  const submeter = async (modo: "qr" | "imprimir") => {
    if (enviando) return;
    const e = validarForm(form);
    setErros(e);
    if (Object.keys(e).length) {
      toast(e.cpf ? "Informe um CPF válido" : "Corrija os campos destacados", "erro");
      if (e.cpf) { setConfirmando(false); focar(cpfRef.current); return; }
      if (e.nome || e.telefone) { abrirConfirmacao(true); return; }
      const el = formCardRef.current;
      el?.classList.remove("shake");
      void el?.offsetWidth;
      el?.classList.add("shake");
      return;
    }
    setEnviando(true);
    try {
      const res = await dados.criar({ ...form, setor: normalizarSetor(form.setor)! });
      const nome = form.nome.trim();
      setConfirmando(false);
      setConfirmado(false);
      setForm(FORM_VAZIO);
      autoDe.current = null;
      setNovoId(res.id);
      setTimeout(() => setNovoId(null), 2500);
      void carregar();
      if (modo === "qr") {
        try {
          const sessao = await dados.gerarSessao(res.id);
          pedirNotificacao();
          setAtivo({ id: res.id, nome, sessao, assinado: false, a: res });
        } catch (err) {
          toast(`Atendimento salvo, mas o QR não foi gerado: ${mensagemErro(err)}`, "erro");
          focar(cpfRef.current);
        }
      } else {
        imprimirFicha(res);
        focar(cpfRef.current);
      }
    } catch (err) {
      toast(mensagemErro(err, "Erro ao criar atendimento"), "erro");
    } finally {
      setEnviando(false);
    }
  };

  const abrirDetalhe = (a: Atendimento) => {
    setDetalhe(a);
    setDetalheImg(undefined);
    setDetalheSessao(null);
    void dados.registrarAcesso("ver_atendimento", a.id);
  };

  const gerarQrDetalhe = async (id: string) => {
    try { setDetalheSessao(await dados.gerarSessao(id)); pedirNotificacao(); }
    catch (err) { toast(mensagemErro(err), "erro"); }
  };

  const escolherAnexo = (a: Atendimento) => {
    anexoAlvo.current = a;
    if (arquivoRef.current) { arquivoRef.current.value = ""; arquivoRef.current.click(); }
  };

  const imprimirFicha = (a: Atendimento) => {
    setImpressao({ tipo: "ficha", a });
    void dados.registrarAcesso("imprimir", a.id);
  };

  const novaVisitaDe = (a: Atendimento) => {
    autoDe.current = null;
    setForm({ ...FORM_VAZIO, cpf: a.cpf, setor: a.setor ?? "" });
    setErros({});
    setDetalhe(null);
    setView("atendimento");
    toast(`Novo atendimento para ${primeiroNome(a.nome)}`, "info");
  };

  const confirmarExclusao = async (a: Atendimento) => {
    try {
      await dados.excluir(a);
      setDetalhe(null);
      if (ativo?.id === a.id) setAtivo(null);
      await carregar();
      toast("Atendimento excluído", "info");
    } catch (err) { toast(mensagemErro(err), "erro"); }
  };

  const verPendentes = () => {
    setFiltroStatus("pendente"); setPeriodo(""); setFiltroSetor(""); setBusca("");
    setView("historico");
  };

  // ---------- histórico filtrado ----------

  const filtrada = useMemo(() => {
    const termo = buscaDeferida.trim().toLowerCase();
    const digitos = soDigitos(termo);
    let ini = 0;
    if (periodo) {
      const d = new Date(); d.setHours(0, 0, 0, 0);
      if (periodo !== "hoje") d.setDate(d.getDate() - (Number(periodo) - 1));
      ini = d.getTime();
    }
    return lista.filter((a) => {
      if (filtroSetor && a.setor !== filtroSetor) return false;
      if (filtroStatus && a.status !== filtroStatus) return false;
      if (ini && new Date(a.created_at).getTime() < ini) return false;
      if (!termo) return true;
      if (a.nome.toLowerCase().includes(termo) || (a.motivo ?? "").toLowerCase().includes(termo) || (a.setor ?? "").toLowerCase().includes(termo)) return true;
      return digitos.length >= 3 && (soDigitos(a.cpf).includes(digitos) || soDigitos(a.telefone).includes(digitos));
    });
  }, [lista, buscaDeferida, filtroSetor, filtroStatus, periodo]);

  useEffect(() => setLimite(POR_PAGINA), [buscaDeferida, filtroSetor, filtroStatus, periodo]);

  const grupos = useMemo(() => {
    const out: { dia: string; itens: Atendimento[] }[] = [];
    for (const a of filtrada.slice(0, limite)) {
      const k = diaLocal(new Date(a.created_at));
      const g = out[out.length - 1];
      if (g && g.dia === k) g.itens.push(a); else out.push({ dia: k, itens: [a] });
    }
    return out;
  }, [filtrada, limite]);

  const filtrosAtivos = !!(busca || filtroSetor || filtroStatus || periodo);
  const limparFiltros = () => { setBusca(""); setFiltroSetor(""); setFiltroStatus(""); setPeriodo(""); };

  const exportar = async (tipo: "csv" | "pdf") => {
    const rows = filtrosAtivos ? filtrada : lista;
    if (!rows.length) { toast("Nada para exportar", "info"); return; }
    if (tipo === "csv") {
      baixarCsv(rows);
      void dados.registrarAcesso("exportar_csv", null, { linhas: rows.length });
      toast(`CSV baixado (${rows.length} registros)`, "ok");
      return;
    }
    toast("Preparando o relatório… na janela de impressão, escolha “Salvar como PDF”.", "info");
    try {
      const assinaturas = await dados.assinaturasEmLote(rows.filter((a) => a.status === "concluido").map((a) => a.id));
      setImpressao({ tipo: "relatorio", rows, assinaturas });
      void dados.registrarAcesso("exportar_pdf", null, { linhas: rows.length });
    } catch (err) { toast(mensagemErro(err), "erro"); }
  };

  const stats = useMemo(() => {
    const hoje = diaLocal(new Date());
    let pend = 0, hojeN = 0, assinHoje = 0;
    for (const a of lista) {
      if (a.status !== "concluido") pend++;
      if (diaLocal(new Date(a.created_at)) === hoje) { hojeN++; if (a.status === "concluido") assinHoje++; }
    }
    return { pendentes: pend, hoje: hojeN, assinHoje };
  }, [lista, agora]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- atalhos ----------
  const modalAberto = !!(ativo || detalhe || anexo || excluir || ajuda);
  useAtalhos([
    { tecla: "Enter", ctrl: true, acao: () => {
      if (confirmando) document.getElementById("btn-confirmar")?.click();
      else if (view === "atendimento" && !modalAberto) { if (confirmado) submeter("qr"); else abrirConfirmacao(); }
    } },
    { tecla: "p", ctrl: true, acao: () => { if (view === "atendimento" && confirmado && !confirmando && !modalAberto) submeter("imprimir"); } },
    { tecla: "k", ctrl: true, acao: () => { setView("historico"); focar(buscaRef.current); } },
    { tecla: "f", ctrl: true, acao: () => { setView("historico"); focar(buscaRef.current); } },
    { tecla: "l", ctrl: true, acao: () => { if (!podeGravar) return; setAtivo(null); novoAtendimento(); } },
    { tecla: "1", alt: true, acao: () => { if (podeGravar) setView("atendimento"); } },
    { tecla: "2", alt: true, acao: () => setView("historico") },
    { tecla: "3", alt: true, acao: () => setView("painel") },
    { tecla: "?", acao: () => setAjuda(true) }
  ]);

  const motivoRestante = MOTIVO_MAX - form.motivo.length;
  const temRascunho = Object.values(form).some((v) => v.trim());
  const pend = stats.pendentes;

  const navBtn = (v: View, icon: string, label: string, atalho: string, badge?: number) => (
    <button key={v} className={`nav-btn ${view === v ? "on" : ""}`} onClick={() => setView(v)} title={atalho ? `${label} (${atalho})` : label}>
      {view === v && <motion.span layoutId="nav-ativo" className="nav-pill" transition={MOLA} />}
      <span className="nav-ico">
        <Icon name={icon} />
        {!!badge && <span key={badge} className="nav-badge" aria-label={`${badge} pendentes`}>{badge > 99 ? "99+" : badge}</span>}
      </span>
      <span>{label}</span>
    </button>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <img className="logo" src="/icon.svg" alt="Protocolo LT3" title="Protocolo LT3" />
        <LayoutGroup>
          <nav>
            {podeGravar && navBtn("atendimento", "user", "Atender", "Alt+1")}
            {navBtn("historico", "inbox", "Histórico", "Alt+2", pend)}
            {navBtn("painel", "chart", "Painel", "Alt+3")}
            {admin && navBtn("acessos", "eye", "Acessos", "")}
            {admin && navBtn("usuarios", "users", "Usuários", "")}
          </nav>
        </LayoutGroup>
        <div className="sidebar-foot">
          <SyncBotao estado={fila} offline={offline} />
          <button className="nav-btn" onClick={() => setAjuda(true)} title="Atalhos de teclado (?)"><span className="nav-ico"><Icon name="keyboard" /></span><span>Atalhos</span></button>
          <button className="nav-btn" onClick={() => setTema(tema === "escuro" ? "claro" : "escuro")} title="Alternar tema">
            <span className="nav-ico"><Icon name={tema === "escuro" ? "sun" : "moon"} /></span><span>{tema === "escuro" ? "Claro" : "Escuro"}</span>
          </button>
          <button className="nav-btn" onClick={sair} title={`Sair (${perfil.nome || perfil.email || ""})`}>
            <span className="nav-ico"><Icon name="logout" /></span><span>Sair</span>
          </button>
        </div>
      </aside>

      <div className="main" ref={mainRef}>
        <header className="topbar">
          <div className="hello">
            <h1>{saudacao(agora.getHours())}{perfil.nome ? `, ${primeiroNome(perfil.nome)}` : ""}</h1>
            <p>{capitalizar(agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))} · {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</p>
          </div>
          <div className="stats">
            <div className="stat"><span className="stat-ico"><Icon name="user" size={16} /></span><div><motion.strong key={stats.hoje} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={MOLA}><Num valor={stats.hoje} /></motion.strong><small>Atendimentos hoje</small></div></div>
            <div className="stat"><span className="stat-ico ok"><Icon name="check" size={16} /></span><div><motion.strong key={stats.assinHoje} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={MOLA}><Num valor={stats.assinHoje} /></motion.strong><small>Assinados hoje</small></div></div>
          </div>
        </header>

        <AnimatePresence mode="wait" initial={false}>
        {view === "atendimento" && podeGravar && (
          <Vista key="atendimento"><main className="atender">
            {pend > 0 && (
              <button className="pend-alert" onClick={verPendentes}>
                <span className="pend-alert-ico"><Icon name="bell" size={16} /><i /></span>
                <span><strong>{pend} atendimento{pend > 1 ? "s" : ""}</strong> aguardando assinatura</span>
                <span className="pend-alert-go">Ver pendentes →</span>
              </button>
            )}

            <section className="card form-card" ref={formCardRef} onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("shake"); }}>
              <div className="card-head">
                <div>
                  <h2><span className="h-ico"><Icon name="user" size={16} /></span>Novo atendimento</h2>
                  <p className="muted">Digite o CPF. Se o visitante já veio antes, os dados aparecem para você confirmar com ele.</p>
                </div>
                {temRascunho && <button className="icon-btn" onClick={novoAtendimento} title="Limpar formulário (Ctrl+L)"><Icon name="eraser" /></button>}
              </div>

              {!confirmado ? (
                <form onSubmit={(e) => { e.preventDefault(); abrirConfirmacao(); }} noValidate>
                  <div className={`cpf-step ${cpfValido ? (cadastro ? "found" : "new") : cpfCompleto ? "bad" : ""}`}>
                    <label htmlFor="cpf">CPF do visitante</label>
                    <div className="cpf-input">
                      <Icon name="search" size={20} />
                      <input id="cpf" ref={cpfRef} autoFocus inputMode="numeric" autoComplete="off" placeholder="000.000.000-00"
                        className={cpfCompleto && !cpfValido ? "invalid" : ""}
                        value={form.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} />
                      <span className="cpf-state">
                        {cpfValido ? <span className="pill ok"><Icon name="check" size={14} />{cadastro ? "Encontrado" : "Novo"}</span>
                          : cpfCompleto ? <span className="pill err">Inválido</span>
                          : <span className="cpf-prog"><i style={{ width: `${(cpfDig.length / 11) * 100}%` }} /></span>}
                      </span>
                    </div>
                    {cpfCompleto && !cpfValido
                      ? <span className="err">CPF inválido — confira os números digitados.</span>
                      : <span className="hint">Ao completar os 11 números, os dados do visitante abrem para confirmação.</span>}
                  </div>
                </form>
              ) : (
                <form className="form-visita" onSubmit={(e) => { e.preventDefault(); submeter("qr"); }} noValidate>
                  <div className="visitante">
                    <span className="avatar lg">{iniciais(form.nome)}</span>
                    <div className="visitante-info">
                      <small><Icon name="check" size={12} />Visitante confirmado</small>
                      <strong>{form.nome}</strong>
                      <span>{form.cpf} · {form.telefone}</span>
                    </div>
                    <div className="visitante-acoes">
                      <button type="button" className="btn ghost sm" onClick={() => abrirConfirmacao(true)}><Icon name="eraser" size={14} />Editar</button>
                      <button type="button" className="btn ghost sm" onClick={novoAtendimento} title="Ctrl+N"><Icon name="repeat" size={14} />Trocar</button>
                    </div>
                  </div>

                  {cadastro && cadastro.visitas.length > 0 && (
                    <div className="cd-repetir">
                      <small>Repetir visita anterior:</small>
                      {cadastro.visitas.slice(0, 3).map((v) => (
                        <button type="button" key={v.id} className={`quick-chip ${form.setor === v.setor && form.motivo === v.motivo ? "on" : ""}`} onClick={() => repetirVisita(v)} title={`${dataCurta(v.created_at)} — ${v.motivo ?? ""}`}>
                          <Icon name="repeat" size={12} />{v.setor ?? "—"} · {(v.motivo ?? "").slice(0, 26)}{(v.motivo ?? "").length > 26 ? "…" : ""}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor="setor"><span>Setor a visitar</span></label>
                    <SetorPicker id="setor" value={form.setor} invalid={!!erros.setor} frequentes={setoresFrequentes} onChange={(v) => {
                      set("setor", v);
                      if (normalizarSetor(v) && !form.motivo) focar(motivoRef.current);
                    }} />
                    {erros.setor && <span className="err">{erros.setor}</span>}
                  </div>

                  <div className="field">
                    <label htmlFor="motivo">
                      <span>Motivo da visita</span>
                      <span className={`counter ${motivoRestante < 30 ? "low" : ""}`}>{form.motivo.length}/{MOTIVO_MAX}</span>
                    </label>
                    <textarea id="motivo" ref={motivoRef} rows={2} maxLength={MOTIVO_MAX} className={erros.motivo ? "invalid" : ""}
                      placeholder="Descreva o motivo ou escolha uma sugestão abaixo"
                      value={form.motivo} onChange={(e) => set("motivo", e.target.value)} />
                    <div className="quick">
                      <span><Icon name="spark" size={14} /></span>
                      {motivosRapidos.map((m) => (
                        <button type="button" key={m} className={`quick-chip ${form.motivo === m ? "on" : ""}`} onClick={() => { set("motivo", m); motivoRef.current?.focus(); }}>{m}</button>
                      ))}
                    </div>
                    {erros.motivo && <span className="err">{erros.motivo}</span>}
                  </div>

                  <div className="form-actions">
                    <button type="submit" className="btn primary shine" disabled={enviando}>
                      {enviando ? <span className="spinner" /> : <Icon name="qr" />}Gerar QR para assinatura<Kbd>Ctrl ↵</Kbd>
                    </button>
                    <button type="button" className="btn ghost" disabled={enviando} onClick={() => submeter("imprimir")} title="Ctrl+P"><Icon name="print" />Imprimir ficha</button>
                  </div>
                </form>
              )}

            </section>
          </main></Vista>
        )}

        {view === "historico" && (
          <Vista key="historico"><main className="historico">
            <section className="card list-card">
              <div className="list-head">
                <h2><span className="h-ico"><Icon name="inbox" size={16} /></span>Histórico <span className="count">{filtrada.length}{filtrosAtivos ? ` de ${lista.length}` : ""}</span></h2>
                <div className="list-actions">
                  <button className="btn ghost sm" onClick={() => exportar("csv")} title={filtrosAtivos ? "Exporta apenas os itens filtrados" : "Exporta todos"}><Icon name="download" size={16} />CSV</button>
                  <button className="btn ghost sm" onClick={() => exportar("pdf")} title={filtrosAtivos ? "Exporta apenas os itens filtrados" : "Exporta todos"}><Icon name="download" size={16} />PDF</button>
                  {podeGravar && <button className="btn primary sm" onClick={novoAtendimento}><Icon name="user" size={16} />Novo atendimento</button>}
                </div>
              </div>
              <div className="filters">
                <div className="search">
                  <Icon name="search" size={16} />
                  <input ref={buscaRef} autoFocus placeholder="Buscar nome, CPF, telefone ou motivo..." value={busca} onChange={(e) => setBusca(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setBusca(""); e.currentTarget.blur(); } }} />
                  {busca ? <button className="icon-btn" onClick={() => setBusca("")} title="Limpar"><Icon name="x" size={16} /></button> : <Kbd>Ctrl K</Kbd>}
                </div>
                <select value={filtroSetor} onChange={(e) => setFiltroSetor(e.target.value)} className={filtroSetor ? "on" : ""}>
                  <option value="">Todos os setores</option>
                  {SETORES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <div className="filters-row">
                  <div className="seg">
                    {([["", "Tudo"], ["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"]] as const).map(([v, l]) => (
                      <button key={v} className={periodo === v ? "on" : ""} onClick={() => setPeriodo(v)}>{l}</button>
                    ))}
                  </div>
                  <div className="seg">
                    {([["", "Todos", 0], ["pendente", "Pendentes", pend], ["concluido", "Assinados", 0]] as const).map(([v, l, n]) => (
                      <button key={v} className={filtroStatus === v ? "on" : ""} onClick={() => setFiltroStatus(v)}>
                        {l}{n > 0 && <span className="seg-badge">{n}</span>}
                      </button>
                    ))}
                  </div>
                  {filtrosAtivos && <button className="link" onClick={limparFiltros}><Icon name="x" size={14} />Limpar filtros</button>}
                </div>
              </div>

              {!carregado ? (
                <div className="list">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton-item" />)}</div>
              ) : filtrada.length === 0 ? (
                <div className="empty">
                  <div className="empty-ico"><Icon name={lista.length ? "filter" : "inbox"} size={28} /></div>
                  <p>{filtroStatus === "pendente" && lista.length ? "Nenhum atendimento pendente. Tudo assinado! 🎉" : lista.length ? "Nenhum atendimento corresponde aos filtros." : "Nenhum atendimento registrado ainda."}</p>
                  {filtrosAtivos && <button className="btn ghost sm" onClick={limparFiltros}>Limpar filtros</button>}
                </div>
              ) : (
                <div className="list">
                  {grupos.map((g) => (
                    <div key={g.dia} className="grupo">
                      <div className="grupo-head"><span>{rotuloDia(g.dia)}</span><i /><small>{g.itens.length}</small></div>
                      <ul>
                        {g.itens.map((a, i) => (
                          <motion.li key={a.id} layout="position" className="item-li m" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
                            transition={{ ...MOLA, delay: Math.min(i, 12) * 0.025 }}>
                            <button className={`item ${a.id === novoId ? "novo" : ""}`} onClick={() => abrirDetalhe(a)}>
                              <span className={`avatar ${a.status}`}>{iniciais(a.nome)}</span>
                              <div className="item-main">
                                <strong>{a.nome}</strong>
                                <span className="meta">{a.cpf} · {a.telefone}</span>
                                {a.motivo && <span className="motivo">{a.motivo}</span>}
                              </div>
                              <div className="item-side">
                                {a.setor && <span className="setor-tag">{a.setor}</span>}
                                <span className={`badge ${a.status}`}><i />{a.status === "concluido" ? "Assinado" : "Pendente"}</span>
                                <small>{hora(a.created_at)}</small>
                              </div>
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  {filtrada.length > limite && (
                    <button className="btn ghost more" onClick={() => setLimite((l) => l + POR_PAGINA)}>
                      Mostrar mais ({filtrada.length - limite} restantes)
                    </button>
                  )}
                </div>
              )}
            </section>
          </main></Vista>
        )}

        {view === "painel" && (
          <Vista key="painel">
            <Painel lista={lista} onFiltrarSetor={(s) => { setFiltroSetor(s); setPeriodo(""); setFiltroStatus(""); setBusca(""); setView("historico"); }} />
          </Vista>
        )}
        {view === "acessos" && admin && <Vista key="acessos"><Acessos /></Vista>}
        {view === "usuarios" && admin && <Vista key="usuarios"><Usuarios meuId={perfil.user_id} toast={toast} /></Vista>}
        </AnimatePresence>
      </div>

      {confirmando && cpfValido && (
        <Modal onClose={fecharConfirmacao} largura={520} className="confirm-dados">
          {(fechar) => (
            <div ref={confirmRef} onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("shake"); }}>
              <div className={`cd-head ${cadastro ? "found" : "new"}`}>
                <span className="cd-ico"><Icon name={cadastro ? "check" : "user"} size={22} /></span>
                <div>
                  <small>{cadastro ? "Visitante encontrado" : "Novo visitante"}</small>
                  <h2>{cadastro ? "Confirme os dados com o visitante" : "Cadastre os dados do visitante"}</h2>
                </div>
              </div>

              <section className="cd-sec">
                {cadastro && !editando ? (
                  <>
                    <div className="cd-dados">
                      <span className="avatar lg">{iniciais(form.nome)}</span>
                      <dl>
                        <div className="full"><dt>Nome</dt><dd className="big">{form.nome}</dd></div>
                        <div><dt>CPF</dt><dd>{form.cpf}</dd></div>
                        <div><dt>Telefone</dt><dd>{form.telefone}</dd></div>
                      </dl>
                    </div>
                    <div className="cd-meta">
                      <span><Icon name="clock" size={14} />{cadastro.visitas.length} visita{cadastro.visitas.length > 1 ? "s" : ""} · última em {dataHora(cadastro.visitas[0].created_at)}</span>
                      <button type="button" className="btn ghost sm" onClick={() => { setEditando(true); focar(nomeRef.current); }}><Icon name="eraser" size={14} />Editar dados</button>
                    </div>
                  </>
                ) : (
                  <div className="cd-edit">
                    <div className="field cd-cpf"><label>CPF</label><input value={form.cpf} readOnly tabIndex={-1} /></div>
                    <div className="field">
                      <label htmlFor="nome"><span>Nome completo</span>{cadastro && form.nome !== cadastro.nome && <span className="mudou">alterado</span>}</label>
                      <input id="nome" ref={nomeRef} autoComplete="off" className={erros.nome ? "invalid" : ""} placeholder="Nome do visitante"
                        value={form.nome} onChange={(e) => set("nome", e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("tel")?.focus(); } }} />
                      {erros.nome && <span className="err">{erros.nome}</span>}
                    </div>
                    <div className="field">
                      <label htmlFor="tel"><span>Telefone</span>{cadastro && form.telefone !== cadastro.telefone && <span className="mudou">atualizado</span>}</label>
                      <input id="tel" inputMode="tel" className={erros.telefone ? "invalid" : ""} placeholder="(00) 00000-0000"
                        value={form.telefone} onChange={(e) => set("telefone", mascaraTelefone(e.target.value))}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmarVisitante(fechar); } }} />
                      {erros.telefone && <span className="err">{erros.telefone}</span>}
                    </div>
                    {cadastro && (form.nome !== cadastro.nome || form.telefone !== cadastro.telefone) && (
                      <button type="button" className="link cd-desfazer" onClick={() => { setForm((f) => ({ ...f, nome: cadastro.nome, telefone: cadastro.telefone })); setErros({}); setEditando(false); }}>Desfazer alterações</button>
                    )}
                  </div>
                )}
              </section>

              <div className="cd-actions">
                <button type="button" className="btn ghost" onClick={fechar}>Cancelar</button>
                <button type="button" id="btn-confirmar" className="btn primary shine" onClick={() => confirmarVisitante(fechar)}>
                  <Icon name="check" />Confirmar<Kbd>Enter</Kbd>
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {ativo && (
        <Modal onClose={() => { setAtivo(null); focar(cpfRef.current); }} largura={460} className="qr-modal">
          {(fechar) => (
            <>
              <h2><span className="h-ico"><Icon name="qr" size={16} /></span>Assinatura no celular</h2>
              <p className="muted">Peça ao visitante para escanear o código com a câmera do celular (precisa de internet: 4G ou Wi-Fi).</p>
              <QrPanel
                key={ativo.id + ativo.sessao.token}
                grande
                titulo={ativo.nome}
                sessao={ativo.sessao}
                assinado={ativo.assinado}
                onRenovar={async () => {
                  try { const s = await dados.gerarSessao(ativo.id); setAtivo({ ...ativo, sessao: s }); }
                  catch (err) { toast(mensagemErro(err), "erro"); }
                }}
                onNovo={fechar}
              />
              {ativo.assinado && <AutoFechar ms={4000} fechar={fechar} />}
              {!ativo.assinado && (
                <div className="modal-actions">
                  <button className="btn ghost" onClick={() => imprimirFicha(ativo.a)}><Icon name="print" />Imprimir ficha em papel</button>
                  <button className="btn ghost" onClick={fechar}>Assinar depois</button>
                </div>
              )}
            </>
          )}
        </Modal>
      )}

      {detalhe && (
        <Modal onClose={() => setDetalhe(null)}>
          {() => (
            <>
              <div className="modal-title">
                <span className={`avatar lg ${detalhe.status}`}>{iniciais(detalhe.nome)}</span>
                <div>
                  <h2>{detalhe.nome}</h2>
                  <span className={`badge ${detalhe.status}`}><i />{detalhe.status === "concluido" ? "Assinado" : "Pendente"}</span>
                </div>
              </div>
              <div className="modal-grid">
                <div><label>CPF</label><span>{detalhe.cpf}</span></div>
                <div><label>Telefone</label><span>{detalhe.telefone}</span></div>
                <div><label>Setor</label><span>{detalhe.setor ? <span className="setor-tag">{detalhe.setor}</span> : "—"}</span></div>
                <div><label>Data</label><span>{dataHora(detalhe.created_at)}</span></div>
                <div className="full"><label>Motivo da visita</label><span className="pre">{detalhe.motivo || "—"}</span></div>
                {(() => {
                  const c = cadastros.get(soDigitos(detalhe.cpf));
                  return c && c.visitas.length > 1 ? <div className="full"><label>Histórico</label><span>{c.visitas.length} visitas registradas com este CPF</span></div> : null;
                })()}
              </div>

              {detalhe.status !== "concluido" && podeGravar && (
                detalheSessao ? (
                  <QrPanel key={detalheSessao.token} sessao={detalheSessao} assinado={false}
                    onRenovar={() => gerarQrDetalhe(detalhe.id)} />
                ) : (
                  <button className="btn primary block shine" onClick={() => gerarQrDetalhe(detalhe.id)}>
                    <Icon name="qr" />Gerar QR para assinatura
                  </button>
                )
              )}

              {detalhe.status === "concluido" && (
                <div className="sig-view">
                  {detalheImg === undefined ? <div className="skeleton-item" />
                    : detalheImg === null ? <p className="muted">{detalhe.local ? "A assinatura aparece quando o registro terminar de subir para a nuvem." : "Concluído sem imagem de assinatura registrada."}</p>
                    : detalheImg.mime.startsWith("image/") ? <motion.img src={detalheImg.url} alt="Assinatura" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} />
                    : <a className="btn ghost" href={detalheImg.url} target="_blank" rel="noreferrer"><Icon name="doc" />Abrir PDF assinado</a>}
                </div>
              )}

              <div className="modal-actions wrap">
                <button className="btn ghost" onClick={() => imprimirFicha(detalhe)}><Icon name="print" />Imprimir</button>
                {podeGravar && <>
                  <button className="btn ghost" onClick={() => escolherAnexo(detalhe)}><Icon name="clip" />Anexar</button>
                  <button className="btn ghost" onClick={() => novaVisitaDe(detalhe)} title="Novo atendimento para esta pessoa"><Icon name="repeat" />Nova visita</button>
                  <button className="btn ghost danger-ghost" onClick={() => setExcluir(detalhe)} title="Excluir atendimento"><Icon name="trash" /></button>
                </>}
              </div>
            </>
          )}
        </Modal>
      )}

      {anexo && (
        <Modal onClose={() => { URL.revokeObjectURL(anexo.url); setAnexo(null); }}>
          {(fechar) => (
            <>
              <h2>Confirmar anexo</h2>
              <p className="muted">Verifique o arquivo antes de salvar no atendimento.</p>
              <div className="sig-view">
                {anexo.arquivo.type.startsWith("image/") ? <img src={anexo.url} alt="Prévia do anexo" />
                  : <object data={anexo.url} type="application/pdf" className="pdf-previa"><p className="muted">{anexo.arquivo.name}</p></object>}
              </div>
              <div className="modal-actions">
                <button className="btn ghost" disabled={anexando} onClick={() => escolherAnexo(anexo.a)}>Escolher outro</button>
                <button className="btn primary" disabled={anexando} onClick={async () => {
                  setAnexando(true);
                  try {
                    // Concluído aqui mesmo: a lista não deve avisar "assinatura recebida".
                    avisados.current.add(anexo.a.id);
                    await dados.anexar(anexo.a, anexo.arquivo);
                    fechar();
                    setDetalhe((d) => (d && d.id === anexo.a.id ? { ...d, status: "concluido" } : d));
                    setDetalheImg(await dados.assinatura(anexo.a.id));
                    void carregar();
                    toast(navigator.onLine ? "Anexo salvo" : "Anexo guardado neste computador. Sobe sozinho quando a internet voltar.", "ok");
                  } catch (err) { toast(mensagemErro(err), "erro"); }
                  finally { setAnexando(false); }
                }}>{anexando && <span className="spinner" />}Confirmar anexo</button>
              </div>
            </>
          )}
        </Modal>
      )}

      {excluir && (
        <Confirmar
          perigo
          titulo="Excluir atendimento?"
          texto={`O atendimento de ${excluir.nome} sai da lista. Uma cópia fica guardada na nuvem como histórico, para auditoria.`}
          acao="Excluir"
          onConfirm={() => confirmarExclusao(excluir)}
          onClose={() => setExcluir(null)}
        />
      )}

      {ajuda && (
        <Modal onClose={() => setAjuda(false)} largura={460}>
          {() => (
            <>
              <h2><span className="h-ico"><Icon name="keyboard" size={16} /></span>Atalhos de teclado</h2>
              <ul className="atalhos">
                <li><span>Confirmar visitante / Gerar QR</span><span><Kbd>Ctrl</Kbd><Kbd>Enter</Kbd></span></li>
                <li><span>Imprimir ficha</span><span><Kbd>Ctrl</Kbd><Kbd>P</Kbd></span></li>
                <li><span>Novo atendimento (limpa e vai ao CPF)</span><span><Kbd>Ctrl</Kbd><Kbd>L</Kbd></span></li>
                <li><span>Buscar no histórico</span><span><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span></li>
                <li><span>Atender / Histórico / Painel</span><span><Kbd>Alt</Kbd><Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd></span></li>
                <li><span>Escolher setor filtrado</span><span><Kbd>Enter</Kbd></span></li>
                <li><span>Fechar janela</span><span><Kbd>Esc</Kbd></span></li>
                <li><span>Mostrar esta ajuda</span><span><Kbd>?</Kbd></span></li>
              </ul>
            </>
          )}
        </Modal>
      )}

      <input ref={arquivoRef} type="file" accept="image/png,image/jpeg,application/pdf" hidden onChange={(e) => {
        const arquivo = e.target.files?.[0];
        const a = anexoAlvo.current;
        if (!arquivo || !a) return;
        setAnexo((ant) => { if (ant) URL.revokeObjectURL(ant.url); return { a, arquivo, url: URL.createObjectURL(arquivo) }; });
      }} />
      {impressao && <Impressao pedido={impressao} onFim={() => setImpressao(null)} />}

      <Toasts items={toasts} />
    </div>
  );
}
