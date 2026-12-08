import React, { useState } from "react";
import { sb } from "./supabase";
import { Aviso } from "./ui";

export function Entrar() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true); setErro(null); setAviso(null);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
    setOcupado(false);
    if (error) setErro(error.message === "Invalid login credentials" ? "E-mail ou senha incorretos." : error.message);
  };

  const esqueci = async () => {
    if (!email.trim()) { setErro("Digite seu e-mail para receber o link."); return; }
    setOcupado(true); setErro(null);
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setOcupado(false);
    if (error) setErro(error.message);
    else setAviso("Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.");
  };

  return (
    <div className="centro">
      <form className="cartao-auth" onSubmit={entrar} noValidate>
        <img src="/icon.svg" alt="" width={56} height={56} />
        <h1>Painel Protocolo LT3</h1>
        <p className="muted">Registros de visitantes da URE Leste 3. Acesso restrito.</p>
        <label className="campo">
          <span>E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </label>
        {erro && <Aviso>{erro}</Aviso>}
        {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
        <button className="btn primary block" disabled={ocupado || !email || !senha}>{ocupado ? "Entrando…" : "Entrar"}</button>
        <button type="button" className="link" onClick={esqueci} disabled={ocupado}>Esqueci minha senha</button>
      </form>
    </div>
  );
}

export function DefinirSenha({ onPronto }: { onPronto: () => void }) {
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (senha.length < 10) { setErro("Use pelo menos 10 caracteres."); return; }
    if (senha !== repetir) { setErro("As senhas não conferem."); return; }
    setOcupado(true); setErro(null);
    const { error } = await sb.auth.updateUser({ password: senha });
    setOcupado(false);
    if (error) setErro(error.message); else onPronto();
  };

  return (
    <div className="centro">
      <form className="cartao-auth" onSubmit={salvar} noValidate>
        <img src="/icon.svg" alt="" width={56} height={56} />
        <h1>Crie sua senha</h1>
        <p className="muted">Ela será usada para entrar no painel. Mínimo de 10 caracteres.</p>
        <label className="campo">
          <span>Nova senha</span>
          <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus />
        </label>
        <label className="campo">
          <span>Repita a senha</span>
          <input type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </label>
        {erro && <Aviso>{erro}</Aviso>}
        <button className="btn primary block" disabled={ocupado}>{ocupado ? "Salvando…" : "Salvar senha"}</button>
      </form>
    </div>
  );
}
