import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { Session } from "@supabase/supabase-js";
import { sb, DEMO, DEMO_IDS, demo, configurado, type Perfil, type Papel } from "./dados";
import { Icon, MOLA } from "./components";

export type EstadoLogin =
  | { tipo: "carregando" }
  | { tipo: "fora" }
  | { tipo: "definir-senha" }
  | { tipo: "sem-acesso"; email: string }
  | { tipo: "dentro"; perfil: Perfil };

// Link de convite/recuperação chega como #access_token=...&type=invite|recovery.
// Lido uma vez, quando o módulo carrega: o Supabase limpa o endereço logo depois de abrir a sessão.
const HASH_INICIAL = typeof window !== "undefined" ? window.location.hash : "";
const VEIO_PARA_DEFINIR_SENHA = /type=(invite|recovery|signup)/.test(HASH_INICIAL);
/** Link vencido ou já usado: #error=access_denied&error_code=otp_expired&error_description=... */
export const ERRO_DO_LINK: string | null = (() => {
  const p = new URLSearchParams(HASH_INICIAL.replace(/^#/, ""));
  const codigo = p.get("error_code") ?? p.get("error");
  if (!codigo) return null;
  if (codigo === "otp_expired") return "Este link de convite ou de senha venceu ou já foi usado. Peça um novo ao administrador, ou use \"Esqueci minha senha\".";
  return p.get("error_description")?.replace(/\+/g, " ") ?? "Não foi possível abrir o link. Peça um novo ao administrador.";
})();

/** Sessão do Supabase + perfil (papel). No modo demonstração, o papel escolhido na tela de entrada. */
export function useLogin(): [EstadoLogin, () => void, () => void] {
  const [sessao, setSessao] = useState<Session | null | undefined>(DEMO ? null : undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [definirSenha, setDefinirSenha] = useState(!DEMO && VEIO_PARA_DEFINIR_SENHA);
  const [papelDemo, setPapelDemo] = useState<Papel | null>(DEMO ? demo.papel() : null);

  useEffect(() => {
    if (DEMO) {
      const h = () => setPapelDemo(demo.papel());
      window.addEventListener("protocolo:demo", h);
      return () => window.removeEventListener("protocolo:demo", h);
    }
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = sb.auth.onAuthStateChange((evento, s) => {
      setSessao(s);
      if (evento === "PASSWORD_RECOVERY") setDefinirSenha(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const uid = sessao?.user.id;
  useEffect(() => {
    if (DEMO) return;
    if (!uid) { setPerfil(undefined); return; }
    sb.from("perfis").select("user_id, email, nome, papel").eq("user_id", uid).maybeSingle()
      .then(({ data }) => setPerfil((data as Perfil | null) ?? null));
  }, [uid]);

  const sair = () => {
    if (DEMO) { demo.sair(); window.dispatchEvent(new Event("protocolo:demo")); return; }
    void sb.auth.signOut();
  };
  const senhaDefinida = () => { setDefinirSenha(false); history.replaceState(null, "", window.location.pathname); };

  let estado: EstadoLogin;
  if (DEMO) {
    estado = papelDemo
      ? { tipo: "dentro", perfil: { user_id: DEMO_IDS[papelDemo], email: `${papelDemo}@demo`, nome: NOMES_DEMO[papelDemo], papel: papelDemo } }
      : { tipo: "fora" };
  } else if (sessao === undefined) estado = { tipo: "carregando" };
  else if (!sessao) estado = { tipo: "fora" };
  else if (definirSenha) estado = { tipo: "definir-senha" };
  else if (perfil === undefined) estado = { tipo: "carregando" };
  else if (perfil === null) estado = { tipo: "sem-acesso", email: sessao.user.email ?? "" };
  else estado = { tipo: "dentro", perfil };
  return [estado, sair, senhaDefinida];
}

const NOMES_DEMO: Record<Papel, string> = { recepcao: "Recepção Demo", leitura: "Consulta Demo", admin: "Admin Demo" };

function Cartao({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-fundo">
      <div className="auth-aurora" aria-hidden="true"><i /><i /><i /></div>
      <motion.div className="auth-cartao" initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={MOLA}>
        <motion.img src="/icon.svg" alt="" width={56} height={56} initial={{ rotate: -12, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.1 }} />
        {children}
      </motion.div>
    </div>
  );
}

export function TelaCarregando() {
  return <div className="auth-fundo"><span className="spinner grande" aria-label="Carregando" /></div>;
}

export function NaoConfigurado() {
  return (
    <Cartao>
      <h1>Sistema não configurado</h1>
      <p className="muted">Defina VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY e VITE_API_URL e gere o build de novo.</p>
    </Cartao>
  );
}

export function SemAcesso({ email, sair }: { email: string; sair: () => void }) {
  return (
    <Cartao>
      <h1>Acesso não liberado</h1>
      <p className="muted">Sua conta ({email}) ainda não tem permissão. Fale com um administrador.</p>
      <button className="btn ghost block" onClick={sair}><Icon name="logout" />Sair</button>
    </Cartao>
  );
}

export function Entrar() {
  if (!configurado) return <NaoConfigurado />;
  return DEMO ? <EntrarDemo /> : <EntrarSupabase />;
}

function EntrarDemo() {
  const opcoes: [Papel, string, string, string][] = [
    ["recepcao", "user", "Recepção", "Cadastra visitantes, gera QR, anexa e imprime"],
    ["leitura", "eye", "Somente leitura", "Consulta histórico e painel"],
    ["admin", "shield", "Administrador", "Tudo, mais usuários e log de acessos"]
  ];
  const entrar = (p: Papel) => { demo.entrar(p); window.dispatchEvent(new Event("protocolo:demo")); };
  return (
    <Cartao>
      <h1>Sistema Protocolo</h1>
      <p className="muted">Modo demonstração: os dados ficam só na memória da API local. Escolha como entrar:</p>
      <div className="demo-papeis">
        {opcoes.map(([p, ic, t, d], i) => (
          <motion.button key={p} className="demo-papel" onClick={() => entrar(p)}
            initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ ...MOLA, delay: 0.15 + i * 0.06 }}
            whileHover={{ x: 4 }} whileTap={{ scale: 0.98 }}>
            <span className="demo-papel-ico"><Icon name={ic} /></span>
            <span><strong>{t}</strong><small>{d}</small></span>
          </motion.button>
        ))}
      </div>
    </Cartao>
  );
}

function EntrarSupabase() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(ERRO_DO_LINK);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => { if (ERRO_DO_LINK) history.replaceState(null, "", window.location.pathname); }, []);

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
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/app/` });
    setOcupado(false);
    if (error) setErro(error.message);
    else setAviso("Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.");
  };

  return (
    <Cartao>
      <form onSubmit={entrar} noValidate className="auth-form">
        <h1>Sistema Protocolo</h1>
        <p className="muted">URE Leste 3 · acesso restrito.</p>
        <label className="field"><span>E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required /></label>
        <label className="field"><span>Senha</span>
          <input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        {erro && <motion.p className="err" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>{erro}</motion.p>}
        {aviso && <p className="ok-msg">{aviso}</p>}
        <button className="btn primary block shine" disabled={ocupado || !email || !senha}>{ocupado ? <span className="spinner" /> : null}Entrar</button>
        <button type="button" className="link" onClick={esqueci} disabled={ocupado}>Esqueci minha senha</button>
      </form>
    </Cartao>
  );
}

export function DefinirSenha({ onPronto }: { onPronto: () => void }) {
  const [senha, setSenha] = useState("");
  const [conf, setConf] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (senha.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (senha !== conf) { setErro("As senhas não conferem."); return; }
    setOcupado(true); setErro(null);
    const { error } = await sb.auth.updateUser({ password: senha });
    setOcupado(false);
    if (error) setErro(error.message); else onPronto();
  };

  return (
    <Cartao>
      <form onSubmit={salvar} noValidate className="auth-form">
        <h1>Crie sua senha</h1>
        <p className="muted">Você vai usar esta senha para entrar no sistema.</p>
        <label className="field"><span>Nova senha</span>
          <input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} autoFocus /></label>
        <label className="field"><span>Repita a senha</span>
          <input type="password" autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} /></label>
        {erro && <p className="err">{erro}</p>}
        <button className="btn primary block" disabled={ocupado}>{ocupado ? <span className="spinner" /> : null}Salvar senha</button>
      </form>
    </Cartao>
  );
}
