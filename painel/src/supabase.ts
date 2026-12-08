import { createClient } from "@supabase/supabase-js";

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").replace(/\/+$/, "");

export const configurado = !!(URL_SUPABASE && CHAVE);

export const sb = createClient(URL_SUPABASE || "http://localhost", CHAVE || "sem-chave", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
});

export type Papel = "leitura" | "admin";
export type Perfil = { user_id: string; email: string | null; nome: string | null; papel: Papel };

export type Atendimento = {
  id: string;
  nome: string;
  cpf: string;
  telefone: string;
  setor: string | null;
  motivo: string | null;
  status: "pendente" | "concluido";
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  recebido_em: string;
  estacao_id: string;
};

export type Assinatura = {
  id: number;
  atendimento_id: string;
  storage_path: string;
  mime: string;
  origem: "celular" | "anexo" | "desconhecida";
  sha256: string;
  tamanho: number;
  registrada_em: string;
  recebido_em: string;
};

export type Evento = {
  id: number;
  atendimento_id: string;
  tipo: "criado" | "alterado" | "concluido" | "excluido" | "assinatura_recebida";
  dados: Record<string, unknown>;
  ocorrido_em: string;
};

export type AcaoAcesso = "ver_atendimento" | "ver_assinatura" | "exportar_csv" | "imprimir";

/** Registra no log de acessos (LGPD). Falha aqui não impede o uso do painel. */
export async function registrarAcesso(acao: AcaoAcesso, atendimentoId?: string | null, detalhes?: Record<string, unknown>) {
  const { error } = await sb.from("acessos_log").insert({ acao, atendimento_id: atendimentoId ?? null, detalhes: detalhes ?? null });
  if (error) console.warn("log de acesso:", error.message);
}

/** Chamada às rotas de administração da API (Render), com o login atual. */
export async function apiPainel<T>(metodo: "GET" | "POST" | "DELETE", caminho: string, corpo?: unknown): Promise<T> {
  if (!API_URL) throw new Error("VITE_API_URL não configurada");
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessão expirada. Entre novamente.");
  const res = await fetch(`${API_URL}/v1/painel${caminho}`, {
    method: metodo,
    headers: { authorization: `Bearer ${token}`, ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? `Erro ${res.status}`);
  return json as T;
}

export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const tamanhoLegivel = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
