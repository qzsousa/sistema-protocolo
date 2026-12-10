import React, { useMemo, useState } from "react";
import { SETORES } from "../comum/setores";
import type { Atendimento } from "./dados";
import { Icon, Num } from "./components";

type Periodo = "hoje" | "7" | "30" | "tudo";
const PERIODOS: [Periodo, string][] = [["hoje", "Hoje"], ["7", "7 dias"], ["30", "30 dias"], ["tudo", "Tudo"]];

const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function inicioPeriodo(p: Periodo): number {
  if (p === "tudo") return 0;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (p !== "hoje") d.setDate(d.getDate() - (Number(p) - 1));
  return d.getTime();
}

// ---------- gráfico de colunas (HTML, série única, tooltip por coluna) ----------

type Ponto = { rotulo: string; valor: number; dica: string };

function Colunas({ dados, destacar = "max" }: { dados: Ponto[]; destacar?: "max" | "ultimo" | "nenhum" }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...dados.map((d) => d.valor));
  const iMax = dados.reduce((m, d, i) => (d.valor > dados[m].valor ? i : m), 0);
  const rotular = (i: number) =>
    (destacar === "max" && i === iMax && dados[i].valor > 0) || (destacar === "ultimo" && i === dados.length - 1);
  const passo = dados.length > 16 ? Math.ceil(dados.length / 8) : dados.length > 10 ? 2 : 1;

  return (
    <div className="cols" onMouseLeave={() => setHover(null)}>
      <div className="cols-plot">
        {dados.map((d, i) => (
          <div key={i} className={`col ${hover === i ? "hover" : ""}`} onMouseEnter={() => setHover(i)}>
            {hover === i && <div className="tip"><strong>{d.valor}</strong><span>{d.dica}</span></div>}
            <i style={{ height: `${(d.valor / max) * 100}%`, animationDelay: `${i * 22}ms` }} className={d.valor ? "" : "zero"}>
              {rotular(i) && hover !== i && <span className="col-label">{d.valor}</span>}
            </i>
          </div>
        ))}
      </div>
      <div className="cols-axis">
        {dados.map((d, i) => <span key={i}>{i % passo === 0 ? d.rotulo : ""}</span>)}
      </div>
    </div>
  );
}

function Barras({ dados, onClick }: { dados: { rotulo: string; valor: number }[]; onClick?: (r: string) => void }) {
  const max = Math.max(1, ...dados.map((d) => d.valor));
  return (
    <ul className="bars">
      {dados.map((d, i) => (
        <li key={d.rotulo}>
          <button className="bar-row" onClick={() => onClick?.(d.rotulo)} title={`${d.rotulo}: ${d.valor} atendimento(s) — clique para ver no histórico`}>
            <span className="bar-name">{d.rotulo}</span>
            <span className="bar-track">
              <i style={{ width: `${(d.valor / max) * 100}%`, animationDelay: `${i * 30}ms` }} className={d.valor ? "" : "zero"} />
            </span>
            <span className="bar-val">{d.valor}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Painel({ lista, onFiltrarSetor }: { lista: Atendimento[]; onFiltrarSetor: (s: string) => void }) {
  const [periodo, setPeriodo] = useState<Periodo>("7");

  const d = useMemo(() => {
    const ini = inicioPeriodo(periodo);
    const sel = lista.filter((a) => new Date(a.created_at).getTime() >= ini);
    const concl = sel.filter((a) => a.status === "concluido").length;
    const cpfs = new Set(sel.map((a) => a.cpf));

    const porSetor = new Map<string, number>(SETORES.map((s) => [s, 0]));
    for (const a of sel) if (a.setor) porSetor.set(a.setor, (porSetor.get(a.setor) ?? 0) + 1);
    const setores = [...porSetor].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo));

    const horas = Array.from({ length: 13 }, (_, i) => i + 7); // 7h–19h
    const porHora = new Map<number, number>();
    for (const a of sel) {
      const h = Math.min(19, Math.max(7, new Date(a.created_at).getHours()));
      porHora.set(h, (porHora.get(h) ?? 0) + 1);
    }
    const horario = horas.map((h) => ({ rotulo: `${h}h`, valor: porHora.get(h) ?? 0, dica: `${h}h–${h + 1}h` }));

    // últimos 14 dias — independe do período (tendência)
    const porDia = new Map<string, number>();
    for (const a of lista) {
      const k = diaLocal(new Date(a.created_at));
      porDia.set(k, (porDia.get(k) ?? 0) + 1);
    }
    const dias: Ponto[] = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date();
      dt.setDate(dt.getDate() - i);
      dias.push({
        rotulo: dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        valor: porDia.get(diaLocal(dt)) ?? 0,
        dica: dt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })
      });
    }

    const motivos = new Map<string, number>();
    for (const a of sel) {
      const m = (a.motivo ?? "").trim();
      if (m) motivos.set(m.toLowerCase(), (motivos.get(m.toLowerCase()) ?? 0) + 1);
    }
    const topMotivos = [...motivos].sort((a, b) => b[1] - a[1]).slice(0, 6);

    const visitas = new Map<string, { nome: string; n: number }>();
    for (const a of sel) {
      const v = visitas.get(a.cpf);
      visitas.set(a.cpf, { nome: v?.nome ?? a.nome, n: (v?.n ?? 0) + 1 });
    }
    const frequentes = [...visitas.values()].filter((v) => v.n > 1).sort((a, b) => b.n - a.n).slice(0, 5);

    const nDias = periodo === "tudo"
      ? Math.max(1, new Set(lista.map((a) => diaLocal(new Date(a.created_at)))).size)
      : periodo === "hoje" ? 1 : Number(periodo);

    return {
      total: sel.length, concl, pend: sel.length - concl, unicos: cpfs.size,
      taxa: sel.length ? Math.round((concl / sel.length) * 100) : 0,
      media: Math.round((sel.length / nDias) * 10) / 10,
      setores, horario, dias, topMotivos, frequentes
    };
  }, [lista, periodo]);

  return (
    <div className="painel view-enter">
      <div className="painel-head">
        <div>
          <h2>Painel</h2>
          <p className="muted">Visão geral dos atendimentos</p>
        </div>
        <div className="seg">
          {PERIODOS.map(([v, l]) => <button key={v} className={periodo === v ? "on" : ""} onClick={() => setPeriodo(v)}>{l}</button>)}
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span className="kpi-ico"><Icon name="user" /></span><small>Atendimentos</small><strong><Num valor={d.total} /></strong><em>{d.media.toLocaleString("pt-BR")} por dia</em></div>
        <div className="kpi"><span className="kpi-ico ok"><Icon name="check" /></span><small>Assinados</small><strong><Num valor={d.concl} /></strong>
          <em><span className="mini-track"><i style={{ width: `${d.taxa}%` }} /></span>{d.taxa}%</em></div>
        <div className="kpi"><span className="kpi-ico warn"><Icon name="clock" /></span><small>Pendentes</small><strong><Num valor={d.pend} /></strong><em>aguardando assinatura</em></div>
        <div className="kpi"><span className="kpi-ico"><Icon name="repeat" /></span><small>Visitantes únicos</small><strong><Num valor={d.unicos} /></strong><em>por CPF</em></div>
      </div>

      <div className="painel-grid">
        <section className="card chart-card span-2">
          <h3>Atendimentos nos últimos 14 dias</h3>
          <Colunas dados={d.dias} destacar="ultimo" />
        </section>

        <section className="card chart-card row-2x">
          <h3>Por setor</h3>
          <p className="muted small">Clique para ver no histórico</p>
          {d.total ? <Barras dados={d.setores} onClick={onFiltrarSetor} /> : <Vazio />}
        </section>

        <section className="card chart-card">
          <h3>Horários de maior movimento</h3>
          {d.total ? <Colunas dados={d.horario} /> : <Vazio />}
        </section>

        <section className="card chart-card">
          <h3>Motivos mais frequentes</h3>
          {d.topMotivos.length ? (
            <ol className="rank">
              {d.topMotivos.map(([m, n]) => <li key={m}><span className="cap">{m}</span><b>{n}</b></li>)}
            </ol>
          ) : <Vazio />}
          {d.frequentes.length > 0 && (
            <>
              <h3 className="mt">Visitantes recorrentes</h3>
              <ol className="rank">
                {d.frequentes.map((v) => <li key={v.nome + v.n}><span>{v.nome}</span><b>{v.n}×</b></li>)}
              </ol>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Vazio() {
  return <div className="empty sm"><Icon name="chart" /><p>Sem dados no período.</p></div>;
}
