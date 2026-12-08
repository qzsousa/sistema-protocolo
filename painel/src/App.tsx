import React, { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, configurado, type Perfil } from "./supabase";
import { Entrar, DefinirSenha } from "./Auth";
import Atendimentos from "./Atendimentos";
import Usuarios from "./Usuarios";
import Acessos from "./Acessos";
import { Icon } from "./ui";

type Tela = "atendimentos" | "usuarios" | "acessos";

// Link de convite/recuperação chega como #access_token=...&type=invite|recovery
const veioParaDefinirSenha = () => /type=(invite|recovery)/.test(window.location.hash);

export default function App() {
  const [sessao, setSessao] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [definirSenha, setDefinirSenha] = useState(veioParaDefinirSenha);
  const [tela, setTela] = useState<Tela>("atendimentos");

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = sb.auth.onAuthStateChange((evento, s) => {
      setSessao(s);
      if (evento === "PASSWORD_RECOVERY") setDefinirSenha(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = sessao?.user.id;
  useEffect(() => {
    if (!uid) { setPerfil(undefined); return; }
    sb.from("perfis").select("user_id, email, nome, papel").eq("user_id", uid).maybeSingle()
      .then(({ data }) => setPerfil((data as Perfil | null) ?? null));
  }, [uid]);

  if (!configurado) {
    return (
      <div className="centro">
        <div className="cartao-auth">
          <h1>Painel não configurado</h1>
          <p className="muted">Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY e gere o build novamente.</p>
        </div>
      </div>
    );
  }

  if (sessao === undefined) return <div className="centro"><div className="carregando" aria-label="Carregando" /></div>;

  if (sessao && definirSenha) {
    return <DefinirSenha onPronto={() => { setDefinirSenha(false); history.replaceState(null, "", window.location.pathname); }} />;
  }

  if (!sessao) return <Entrar />;

  if (perfil === undefined) return <div className="centro"><div className="carregando" aria-label="Carregando" /></div>;

  if (perfil === null) {
    return (
      <div className="centro">
        <div className="cartao-auth">
          <img src="/icon.svg" alt="" width={48} height={48} />
          <h1>Acesso não liberado</h1>
          <p className="muted">Sua conta ({sessao.user.email}) não tem permissão para ver os registros. Fale com um administrador.</p>
          <button className="btn ghost" onClick={() => sb.auth.signOut()}>Sair</button>
        </div>
      </div>
    );
  }

  const admin = perfil.papel === "admin";
  const nav = (t: Tela, icone: string, rotulo: string) => (
    <button className={`nav-btn ${tela === t ? "on" : ""}`} onClick={() => setTela(t)} aria-current={tela === t ? "page" : undefined}>
      <Icon name={icone} /><span>{rotulo}</span>
    </button>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="marca">
          <img src="/icon.svg" alt="" width={36} height={36} />
          <div><strong>Protocolo LT3</strong><small>Painel</small></div>
        </div>
        <nav>
          {nav("atendimentos", "inbox", "Atendimentos")}
          {admin && nav("acessos", "eye", "Acessos")}
          {admin && nav("usuarios", "user", "Usuários")}
        </nav>
        <div className="sidebar-foot">
          <div className="quem">
            <strong>{perfil.nome || sessao.user.email}</strong>
            <small>{admin ? "Administrador" : "Somente leitura"}</small>
          </div>
          <button className="nav-btn" onClick={() => sb.auth.signOut()}><Icon name="logout" /><span>Sair</span></button>
        </div>
      </aside>
      <main className="main">
        {tela === "atendimentos" && <Atendimentos />}
        {tela === "acessos" && admin && <Acessos />}
        {tela === "usuarios" && admin && <Usuarios meuId={perfil.user_id} />}
      </main>
    </div>
  );
}
