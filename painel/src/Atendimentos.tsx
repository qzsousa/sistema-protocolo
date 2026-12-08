import React, { useCallback, useEffect, useMemo, useState } from "react";
import { sb, registrarAcesso, dataHora, tamanhoLegivel, type Atendimento, type Assinatura, type Evento } from "./supabase";
import { Icon, Modal, Status, Aviso } from "./ui";

const POR_PAGINA = 50;
const CAMPOS = "id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at, recebido_em, estacao_id";
const FUSO = "-03:00"; // Brasília (sem horário de verão desde 2019)

type Filtros = { busca: string; de: string; ate: string; setor: string; status: "" | "pendente" | "concluido"; excluidos: boolean };
const FILTROS_INICIAIS: Filtros = { busca: "", de: "", ate: "", setor: "", status: "", excluidos: false };

/** "52998" → "529.98" — para buscar CPF digitado sem pontuação no formato salvo. */
function mascaraCpfParcial(d: string) {
  const p = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join(".");
  return d.length > 9 ? `${p}-${d.slice(9, 11)}` : p;
}

const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

function diaSeguinte(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Monta a consulta com os filtros da tela (usada na lista e na exportação). */
function consulta(f: Filtros, contar: boolean) {
  let q = sb.from("atendimentos").select(CAMPOS, contar ? { count: "exact" } : undefined).order("created_at", { ascending: false });
  if (!f.excluidos) q = q.is("deleted_at", null);
  if (f.status) q = q.eq("status", f.status);
  if (f.setor) q = q.eq("setor", f.setor);
  if (f.de) q = q.gte("created_at", `${f.de}T00:00:00${FUSO}`);
  if (f.ate) q = q.lt("created_at", `${diaSeguinte(f.ate)}T00:00:00${FUSO}`);
  const b = f.busca.trim();
  if (b) {
    const digitos = b.replace(/\D/g, "");
    if (/^[\d.\-\s]+$/.test(b) && digitos.length >= 3) q = q.like("cpf", `${mascaraCpfParcial(digitos)}%`);
    else q = q.ilike("nome", `%${escaparLike(b)}%`);
  }
  return q;
}

function csv(linhas: Atendimento[]) {
  const cab = ["Data", "Nome", "CPF", "Telefone", "Setor", "Motivo", "Status", "Excluído em", "ID"];
  const cel = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita fórmula ao abrir no Excel
    return `"${s.replace(/"/g, '""')}"`;
  };
  const corpo = linhas.map((a) => [
    dataHora(a.created_at), a.nome, a.cpf, a.telefone, a.setor, a.motivo,
    a.status === "concluido" ? "Assinado" : "Pendente", a.deleted_at ? dataHora(a.deleted_at) : "", a.id
  ].map(cel).join(";"));
  return "﻿" + [cab.map(cel).join(";"), ...corpo].join("\r\n");
}

export default function Atendimentos() {
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_INICIAIS);
  const [aplicados, setAplicados] = useState<Filtros>(FILTROS_INICIAIS);
  const [pagina, setPagina] = useState(0);
  const [lista, setLista] = useState<Atendimento[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [setores, setSetores] = useState<string[]>([]);
  const [aberto, setAberto] = useState<Atendimento | null>(null);
  const [exportando, setExportando] = useState(false);

  // A busca por texto espera o usuário parar de digitar.
  useEffect(() => {
    const t = setTimeout(() => { setAplicados(filtros); setPagina(0); }, filtros.busca === aplicados.busca ? 0 : 350);
    return () => clearTimeout(t);
  }, [filtros]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    const ini = pagina * POR_PAGINA;
    const { data, count, error } = await consulta(aplicados, true).range(ini, ini + POR_PAGINA - 1);
    setCarregando(false);
    if (error) { setErro(error.message); return; }
    setLista((data ?? []) as Atendimento[]);
    setTotal(count ?? 0);
  }, [aplicados, pagina]);

  useEffect(() => { void carregar(); }, [carregar]);

  useEffect(() => {
    sb.from("atendimentos").select("setor").not("setor", "is", null).order("created_at", { ascending: false }).limit(2000)
      .then(({ data }) => setSetores([...new Set((data ?? []).map((r) => r.setor as string))].sort((a, b) => a.localeCompare(b, "pt-BR"))));
  }, []);

  const exportar = async () => {
    setExportando(true);
    try {
      const todas: Atendimento[] = [];
      for (let ini = 0; ini < 20000; ini += 1000) {
        const { data, error } = await consulta(aplicados, false).range(ini, ini + 999);
        if (error) throw error;
        todas.push(...((data ?? []) as Atendimento[]));
        if (!data || data.length < 1000) break;
      }
      const url = URL.createObjectURL(new Blob([csv(todas)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `atendimentos-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
      URL.revokeObjectURL(url);
      void registrarAcesso("exportar_csv", null, { filtros: aplicados, linhas: todas.length });
    } catch (e) {
      setErro((e as Error).message);
    } finally { setExportando(false); }
  };

  const set = <K extends keyof Filtros>(k: K, v: Filtros[K]) => setFiltros((f) => ({ ...f, [k]: v }));
  const temFiltro = useMemo(() => JSON.stringify(filtros) !== JSON.stringify(FILTROS_INICIAIS), [filtros]);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  return (
    <section>
      <header className="topo">
        <div>
          <h1>Atendimentos</h1>
          <p className="muted">{carregando ? "Carregando…" : `${total.toLocaleString("pt-BR")} registro${total === 1 ? "" : "s"}`}</p>
        </div>
        <div className="acoes">
          <button className="btn ghost" onClick={() => void carregar()} title="Atualizar"><Icon name="refresh" />Atualizar</button>
          <button className="btn primary" onClick={() => void exportar()} disabled={exportando || !total}>
            <Icon name="download" />{exportando ? "Exportando…" : "Exportar CSV"}
          </button>
        </div>
      </header>

      <div className="filtros cartao">
        <label className="campo busca">
          <span>Buscar</span>
          <div className="input-ico">
            <Icon name="search" />
            <input value={filtros.busca} onChange={(e) => set("busca", e.target.value)} placeholder="Nome ou CPF" />
          </div>
        </label>
        <label className="campo"><span>De</span><input type="date" value={filtros.de} onChange={(e) => set("de", e.target.value)} /></label>
        <label className="campo"><span>Até</span><input type="date" value={filtros.ate} onChange={(e) => set("ate", e.target.value)} /></label>
        <label className="campo">
          <span>Setor</span>
          <select value={filtros.setor} onChange={(e) => set("setor", e.target.value)}>
            <option value="">Todos</option>
            {setores.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="campo">
          <span>Status</span>
          <select value={filtros.status} onChange={(e) => set("status", e.target.value as Filtros["status"])}>
            <option value="">Todos</option>
            <option value="concluido">Assinados</option>
            <option value="pendente">Pendentes</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={filtros.excluidos} onChange={(e) => set("excluidos", e.target.checked)} />
          <span>Mostrar excluídos</span>
        </label>
        {temFiltro && <button className="link" onClick={() => setFiltros(FILTROS_INICIAIS)}>Limpar filtros</button>}
      </div>

      {erro && <Aviso>{erro}</Aviso>}

      <div className="cartao tabela-wrap">
        <table className="tabela">
          <thead>
            <tr><th>Data</th><th>Visitante</th><th className="m-oculta">CPF</th><th className="m-oculta">Setor</th><th>Status</th></tr>
          </thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id} tabIndex={0} className={a.deleted_at ? "excluido" : ""}
                onClick={() => setAberto(a)} onKeyDown={(e) => { if (e.key === "Enter") setAberto(a); }}>
                <td className="num">{dataHora(a.created_at)}</td>
                <td><strong>{a.nome}</strong><small className="d-oculta">{a.cpf}</small></td>
                <td className="num m-oculta">{a.cpf}</td>
                <td className="m-oculta">{a.setor ?? "—"}</td>
                <td><Status status={a.status} excluido={!!a.deleted_at} /></td>
              </tr>
            ))}
            {!carregando && !lista.length && (
              <tr><td colSpan={5} className="vazio">Nenhum atendimento encontrado{temFiltro ? " com esses filtros" : ""}.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {paginas > 1 && (
        <nav className="paginacao" aria-label="Páginas">
          <button className="btn ghost sm" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>Anterior</button>
          <span className="muted">Página {pagina + 1} de {paginas}</span>
          <button className="btn ghost sm" disabled={pagina + 1 >= paginas} onClick={() => setPagina((p) => p + 1)}>Próxima</button>
        </nav>
      )}

      {aberto && <Detalhe a={aberto} onClose={() => setAberto(null)} />}
    </section>
  );
}

const ROTULO_EVENTO: Record<Evento["tipo"], string> = {
  criado: "Registrado no computador",
  alterado: "Dados alterados",
  concluido: "Assinatura confirmada",
  excluido: "Excluído no computador",
  assinatura_recebida: "Arquivo de assinatura recebido"
};

const ROTULO_ORIGEM: Record<Assinatura["origem"], string> = {
  celular: "Assinado no celular",
  anexo: "Página assinada anexada",
  desconhecida: "Assinatura (versão anterior do app)"
};

function Detalhe({ a, onClose }: { a: Atendimento; onClose: () => void }) {
  const [assinaturas, setAssinaturas] = useState<(Assinatura & { url: string | null })[] | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void registrarAcesso("ver_atendimento", a.id);
    (async () => {
      const [ass, evs] = await Promise.all([
        sb.from("assinaturas").select("*").eq("atendimento_id", a.id).order("registrada_em", { ascending: false }),
        sb.from("atendimentos_eventos").select("*").eq("atendimento_id", a.id).order("ocorrido_em")
      ]);
      if (!vivo) return;
      if (ass.error || evs.error) { setErro((ass.error ?? evs.error)!.message); return; }
      const lista = (ass.data ?? []) as Assinatura[];
      // Links temporários (5 min): o bucket é privado.
      const { data: urls } = lista.length
        ? await sb.storage.from("assinaturas").createSignedUrls(lista.map((x) => x.storage_path), 300)
        : { data: [] as { path: string | null; signedUrl: string }[] };
      const porCaminho = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
      if (!vivo) return;
      setAssinaturas(lista.map((x) => ({ ...x, url: porCaminho.get(x.storage_path) ?? null })));
      setEventos((evs.data ?? []) as Evento[]);
      if (lista.length) void registrarAcesso("ver_assinatura", a.id, { arquivos: lista.length });
    })();
    return () => { vivo = false; };
  }, [a.id]);

  const imprimir = () => { void registrarAcesso("imprimir", a.id); window.print(); };

  return (
    <Modal titulo={<>{a.nome} <Status status={a.status} excluido={!!a.deleted_at} /></>} onClose={onClose}>
      <div className="detalhe">
        <dl className="dados">
          <div><dt>CPF</dt><dd className="num">{a.cpf}</dd></div>
          <div><dt>Telefone</dt><dd className="num">{a.telefone}</dd></div>
          <div><dt>Setor</dt><dd>{a.setor ?? "—"}</dd></div>
          <div><dt>Registrado em</dt><dd>{dataHora(a.created_at)}</dd></div>
          <div className="largo"><dt>Motivo</dt><dd>{a.motivo ?? "—"}</dd></div>
          {a.deleted_at && <div><dt>Excluído em</dt><dd>{dataHora(a.deleted_at)}</dd></div>}
          <div><dt>Recebido na nuvem</dt><dd>{dataHora(a.recebido_em)}</dd></div>
        </dl>

        {erro && <Aviso>{erro}</Aviso>}

        <h3>Assinatura</h3>
        {assinaturas === null ? <p className="muted">Carregando…</p>
          : !assinaturas.length ? <p className="muted">{a.status === "concluido" ? "O arquivo ainda não chegou à nuvem." : "Ainda não assinado."}</p>
          : assinaturas.map((s, i) => (
            <figure key={s.id} className={`assinatura ${i > 0 ? "antiga" : ""}`}>
              {s.mime === "application/pdf"
                ? <a className="btn ghost" href={s.url ?? undefined} target="_blank" rel="noreferrer"><Icon name="doc" />Abrir PDF</a>
                : s.url ? <img src={s.url} alt={`Assinatura de ${a.nome}`} /> : <p className="muted">Link indisponível</p>}
              <figcaption>
                {i === 0 ? "Atual" : "Anterior"} · {ROTULO_ORIGEM[s.origem]} · {dataHora(s.registrada_em)} · {tamanhoLegivel(s.tamanho)}
                <code title="SHA-256 do arquivo (integridade)">{s.sha256.slice(0, 16)}…</code>
              </figcaption>
            </figure>
          ))}

        <h3>Histórico</h3>
        <ol className="linha-tempo">
          {eventos.map((e) => (
            <li key={e.id}><span className="quando">{dataHora(e.ocorrido_em)}</span><span>{ROTULO_EVENTO[e.tipo]}</span></li>
          ))}
        </ol>

        <div className="modal-acoes nao-imprime">
          <button className="btn ghost" onClick={imprimir}><Icon name="print" />Imprimir</button>
        </div>
      </div>
    </Modal>
  );
}
