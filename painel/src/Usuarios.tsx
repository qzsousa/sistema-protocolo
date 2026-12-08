import React, { useCallback, useEffect, useState } from "react";
import { apiPainel, dataHora, type Papel } from "./supabase";
import { Icon, Aviso } from "./ui";

type Usuario = { id: string; email: string | null; nome: string | null; papel: Papel; criado_em: string };

export default function Usuarios({ meuId }: { meuId: string }) {
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [papel, setPapel] = useState<Papel>("leitura");
  const [ocupado, setOcupado] = useState(false);
  const [remover, setRemover] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try { setLista((await apiPainel<{ usuarios: Usuario[] }>("GET", "/usuarios")).usuarios); }
    catch (e) { setErro((e as Error).message); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const convidar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true); setErro(null); setOk(null);
    try {
      await apiPainel("POST", "/usuarios", { email, nome, papel });
      setOk(`Convite enviado para ${email}. A pessoa recebe um e-mail para criar a senha.`);
      setEmail(""); setNome("");
      await carregar();
    } catch (e2) { setErro((e2 as Error).message); }
    finally { setOcupado(false); }
  };

  const confirmarRemocao = async (id: string) => {
    setErro(null); setOk(null);
    try { await apiPainel("DELETE", `/usuarios/${id}`); setRemover(null); setOk("Acesso removido."); await carregar(); }
    catch (e) { setErro((e as Error).message); }
  };

  return (
    <section>
      <header className="topo">
        <div>
          <h1>Usuários</h1>
          <p className="muted">Quem pode entrar no painel. Ninguém consegue se cadastrar sozinho.</p>
        </div>
      </header>

      <form className="cartao convite" onSubmit={convidar}>
        <h2>Convidar pessoa</h2>
        <div className="convite-campos">
          <label className="campo"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
          <label className="campo">
            <span>Permissão</span>
            <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
              <option value="leitura">Somente leitura</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <button className="btn primary" disabled={ocupado || !email}><Icon name="plus" />{ocupado ? "Enviando…" : "Enviar convite"}</button>
        </div>
        <p className="muted">Administradores também veem o registro de acessos e gerenciam usuários.</p>
      </form>

      {erro && <Aviso>{erro}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}

      <div className="cartao tabela-wrap">
        <table className="tabela">
          <thead><tr><th>Pessoa</th><th>Permissão</th><th className="m-oculta">Desde</th><th aria-label="Ações" /></tr></thead>
          <tbody>
            {(lista ?? []).map((u) => (
              <tr key={u.id} className="sem-clique">
                <td><strong>{u.nome || u.email}</strong>{u.nome && <small>{u.email}</small>}</td>
                <td>{u.papel === "admin" ? <span className="pill sun">Administrador</span> : <span className="pill">Leitura</span>}</td>
                <td className="m-oculta">{dataHora(u.criado_em)}</td>
                <td className="direita">
                  {u.id === meuId ? <small className="muted">você</small>
                    : remover === u.id ? (
                      <span className="confirma-inline">
                        <button className="btn ghost sm" onClick={() => setRemover(null)}>Cancelar</button>
                        <button className="btn danger sm" onClick={() => void confirmarRemocao(u.id)}>Remover</button>
                      </span>
                    ) : <button className="icon-btn" onClick={() => setRemover(u.id)} aria-label={`Remover acesso de ${u.nome || u.email}`}><Icon name="trash" /></button>}
                </td>
              </tr>
            ))}
            {lista && !lista.length && <tr><td colSpan={4} className="vazio">Nenhum usuário.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
