import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { sb, DEMO, type AcaoAcesso } from "./dados";
import { Icon } from "./components";

type Linha = { id: number; user_id: string; acao: AcaoAcesso; atendimento_id: string | null; detalhes: Record<string, unknown> | null; ocorrido_em: string };

const ROTULO: Record<AcaoAcesso, [string, string]> = {
  ver_atendimento: ["Abriu atendimento", "eye"],
  ver_assinatura: ["Viu assinatura", "doc"],
  exportar_csv: ["Exportou CSV", "download"],
  exportar_pdf: ["Exportou PDF", "download"],
  imprimir: ["Imprimiu ficha", "print"]
};
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export default function Acessos() {
  const [linhas, setLinhas] = useState<Linha[] | null>(DEMO ? [] : null);
  const [pessoas, setPessoas] = useState(new Map<string, string>());
  const [visitantes, setVisitantes] = useState(new Map<string, string>());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (DEMO) return;
    (async () => {
      const [log, perfis] = await Promise.all([
        sb.from("acessos_log").select("*").order("ocorrido_em", { ascending: false }).limit(300),
        sb.from("perfis").select("user_id, nome, email")
      ]);
      if (log.error) { setErro(log.error.message); setLinhas([]); return; }
      const ls = (log.data ?? []) as Linha[];
      setPessoas(new Map((perfis.data ?? []).map((p) => [p.user_id, p.nome || p.email || p.user_id.slice(0, 8)])));
      const ids = [...new Set(ls.map((l) => l.atendimento_id).filter(Boolean))] as string[];
      if (ids.length) {
        const { data } = await sb.from("atendimentos").select("id, nome").in("id", ids.slice(0, 300));
        setVisitantes(new Map((data ?? []).map((a) => [a.id, a.nome])));
      }
      setLinhas(ls);
    })();
  }, []);

  return (
    <main className="admin">
      <section className="card list-card">
        <div className="list-head">
          <h2><span className="h-ico"><Icon name="eye" size={16} /></span>Acessos <span className="count">{linhas?.length ?? ""}</span></h2>
        </div>
        <p className="muted">Quem consultou, imprimiu ou exportou dados (últimos 300). Este registro não pode ser alterado nem apagado.</p>
        {erro && <p className="err">{erro}</p>}
        {!linhas ? <div className="list">{[0, 1, 2].map((i) => <div key={i} className="skeleton-item" />)}</div>
          : !linhas.length ? (
            <div className="empty"><div className="empty-ico"><Icon name="eye" size={28} /></div>
              <p>{DEMO ? "O log de acessos fica no Supabase e não existe no modo demonstração." : "Nenhum acesso registrado ainda."}</p></div>
          ) : (
            <ul className="list">
              {linhas.map((l, i) => (
                <motion.li key={l.id} className="item-li m" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }}>
                  <div className="item estatico">
                    <span className="avatar"><Icon name={ROTULO[l.acao][1]} size={16} /></span>
                    <div className="item-main">
                      <strong>{ROTULO[l.acao][0]}{l.detalhes?.linhas != null ? ` (${l.detalhes.linhas} linhas)` : ""}</strong>
                      <span className="meta">{pessoas.get(l.user_id) ?? "Usuário removido"}{l.atendimento_id ? ` · ${visitantes.get(l.atendimento_id) ?? "—"}` : ""}</span>
                    </div>
                    <div className="item-side"><small>{dataHora(l.ocorrido_em)}</small></div>
                  </div>
                </motion.li>
              ))}
            </ul>
          )}
      </section>
    </main>
  );
}
