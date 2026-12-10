import React, { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { chamarApi, type Papel } from "./dados";
import { Icon, MOLA } from "./components";

type Usuario = { id: string; email: string | null; nome: string | null; papel: Papel; criado_em: string };
const ROTULO: Record<Papel, string> = { admin: "Administrador", recepcao: "Recepção", leitura: "Somente leitura" };
const dataCurta = (iso: string) => (iso ? new Date(iso).toLocaleDateString("pt-BR") : "—");
const iniciais = (n: string) => n.trim().split(/[\s@.]+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase() || "?";

export default function Usuarios({ meuId, toast }: { meuId: string; toast: (m: string, k?: "ok" | "erro" | "info") => void }) {
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [papel, setPapel] = useState<Papel>("recepcao");
  const [ocupado, setOcupado] = useState(false);
  const [remover, setRemover] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try { setLista((await chamarApi<{ usuarios: Usuario[] }>("GET", "/v1/painel/usuarios")).usuarios); }
    catch (e) { toast((e as Error).message, "erro"); setLista([]); }
  }, [toast]);
  useEffect(() => { void carregar(); }, [carregar]);

  const convidar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    try {
      await chamarApi("POST", "/v1/painel/usuarios", { email, nome, papel });
      toast(`Convite enviado para ${email}`, "ok");
      setEmail(""); setNome("");
      await carregar();
    } catch (e2) { toast((e2 as Error).message, "erro"); }
    finally { setOcupado(false); }
  };

  const confirmarRemocao = async (id: string) => {
    try { await chamarApi("DELETE", `/v1/painel/usuarios/${id}`); setRemover(null); toast("Acesso removido", "info"); await carregar(); }
    catch (e) { toast((e as Error).message, "erro"); }
  };

  return (
    <main className="admin">
      <section className="card">
        <div className="card-head">
          <div>
            <h2><span className="h-ico"><Icon name="plus" size={16} /></span>Convidar pessoa</h2>
            <p className="muted">Ninguém se cadastra sozinho: a pessoa recebe um e-mail para criar a senha. <strong>Recepção</strong> registra atendimentos; <strong>Somente leitura</strong> consulta; <strong>Administrador</strong> também gerencia usuários e vê o log de acessos.</p>
          </div>
        </div>
        <form className="convite" onSubmit={convidar}>
          <label className="field"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="field"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
          <label className="field"><span>Permissão</span>
            <select value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
              <option value="recepcao">Recepção</option>
              <option value="leitura">Somente leitura</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <button className="btn primary shine" disabled={ocupado || !email}>{ocupado ? <span className="spinner" /> : <Icon name="plus" />}Enviar convite</button>
        </form>
      </section>

      <section className="card list-card">
        <div className="list-head"><h2><span className="h-ico"><Icon name="users" size={16} /></span>Usuários <span className="count">{lista?.length ?? ""}</span></h2></div>
        {!lista ? <div className="list">{[0, 1, 2].map((i) => <div key={i} className="skeleton-item" />)}</div> : (
          <ul className="list">
            <AnimatePresence initial={false}>
              {lista.map((u, i) => (
                <motion.li key={u.id} layout className="item-li m" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -30 }} transition={{ ...MOLA, delay: Math.min(i, 10) * 0.03 }}>
                  <div className="item estatico">
                    <span className={`avatar ${u.papel === "admin" ? "concluido" : ""}`}>{iniciais(u.nome || u.email || "?")}</span>
                    <div className="item-main"><strong>{u.nome || u.email}</strong>{u.nome && <span className="meta">{u.email}</span>}</div>
                    <div className="item-side">
                      <span className={`setor-tag papel-${u.papel}`}>{ROTULO[u.papel]}</span>
                      <small>desde {dataCurta(u.criado_em)}</small>
                      {u.id === meuId ? <small className="muted">você</small>
                        : remover === u.id ? (
                          <span className="confirma-inline">
                            <button className="btn ghost sm" onClick={() => setRemover(null)}>Cancelar</button>
                            <button className="btn danger sm" onClick={() => void confirmarRemocao(u.id)}>Remover</button>
                          </span>
                        ) : <button className="icon-btn" onClick={() => setRemover(u.id)} title="Remover acesso"><Icon name="trash" size={16} /></button>}
                    </div>
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </main>
  );
}
