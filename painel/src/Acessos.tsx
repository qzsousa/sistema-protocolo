import React, { useEffect, useState } from "react";
import { sb, dataHora, type AcaoAcesso } from "./supabase";
import { Aviso } from "./ui";

type Linha = { id: number; user_id: string; acao: AcaoAcesso; atendimento_id: string | null; detalhes: Record<string, unknown> | null; ocorrido_em: string };

const ROTULO: Record<AcaoAcesso, string> = {
  ver_atendimento: "Abriu atendimento",
  ver_assinatura: "Viu assinatura",
  exportar_csv: "Exportou CSV",
  imprimir: "Imprimiu"
};

export default function Acessos() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [pessoas, setPessoas] = useState(new Map<string, string>());
  const [visitantes, setVisitantes] = useState(new Map<string, string>());
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [log, perfis] = await Promise.all([
        sb.from("acessos_log").select("*").order("ocorrido_em", { ascending: false }).limit(300),
        sb.from("perfis").select("user_id, nome, email")
      ]);
      if (log.error) { setErro(log.error.message); return; }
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
    <section>
      <header className="topo">
        <div>
          <h1>Acessos</h1>
          <p className="muted">Quem consultou ou exportou dados pelo painel (últimos 300 registros). Este registro não pode ser alterado.</p>
        </div>
      </header>
      {erro && <Aviso>{erro}</Aviso>}
      <div className="cartao tabela-wrap">
        <table className="tabela">
          <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th className="m-oculta">Visitante</th></tr></thead>
          <tbody>
            {(linhas ?? []).map((l) => (
              <tr key={l.id} className="sem-clique">
                <td className="num">{dataHora(l.ocorrido_em)}</td>
                <td>{pessoas.get(l.user_id) ?? "Usuário removido"}</td>
                <td>{ROTULO[l.acao]}{l.acao === "exportar_csv" && l.detalhes?.linhas != null ? ` (${l.detalhes.linhas} linhas)` : ""}</td>
                <td className="m-oculta">{l.atendimento_id ? visitantes.get(l.atendimento_id) ?? "—" : "—"}</td>
              </tr>
            ))}
            {linhas && !linhas.length && <tr><td colSpan={4} className="vazio">Nenhum acesso registrado ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
