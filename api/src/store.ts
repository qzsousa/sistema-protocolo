import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { LinhaAtendimento } from "./validacao";

export type NovaAssinatura = {
  atendimento_id: string;
  storage_path: string;
  mime: string;
  origem: string;
  sha256: string;
  tamanho: number;
  registrada_em: string;
};

export type Usuario = { id: string; email: string | null; nome: string | null; papel: string; criado_em: string };

/** Tudo que a API precisa do Supabase. Nos testes, é trocado por uma versão em memória. */
export interface Store {
  sincronizar(estacaoId: string, linhas: LinhaAtendimento[]): Promise<string[]>;
  atendimentoDaEstacao(id: string, estacaoId: string): Promise<boolean>;
  assinaturaExiste(atendimentoId: string, sha256: string): Promise<boolean>;
  /** Envia o arquivo ao bucket. Se já existir no mesmo caminho (reenvio), não é erro. */
  enviarArquivo(caminho: string, conteudo: Buffer, mime: string): Promise<void>;
  /** Registra a assinatura. Se já estiver registrada (reenvio), não é erro. */
  registrarAssinatura(a: NovaAssinatura): Promise<void>;
  /** Id do usuário dono do JWT do painel, ou null se inválido/expirado. */
  usuarioDoJwt(jwt: string): Promise<string | null>;
  papel(userId: string): Promise<string | null>;
  convidar(email: string, nome: string | null, papel: string, redirectTo: string | undefined): Promise<string>;
  listarUsuarios(): Promise<Usuario[]>;
  removerAcesso(userId: string): Promise<void>;
}

export const BUCKET = "assinaturas";

export function supabaseStore(url: string, secretKey: string): Store {
  const sb: SupabaseClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  const falha = (onde: string, e: { message: string } | null) => {
    if (e) throw new Error(`${onde}: ${e.message}`);
  };

  return {
    async sincronizar(estacaoId, linhas) {
      const { data, error } = await sb.rpc("sincronizar_atendimentos", { p_estacao_id: estacaoId, p_linhas: linhas });
      falha("sincronizar", error);
      return (data ?? []) as string[];
    },

    async atendimentoDaEstacao(id, estacaoId) {
      const { data, error } = await sb.from("atendimentos").select("id").eq("id", id).eq("estacao_id", estacaoId).maybeSingle();
      falha("atendimento", error);
      return !!data;
    },

    async assinaturaExiste(atendimentoId, sha256) {
      const { data, error } = await sb.from("assinaturas").select("id")
        .eq("atendimento_id", atendimentoId).eq("sha256", sha256).maybeSingle();
      falha("assinatura", error);
      return !!data;
    },

    async enviarArquivo(caminho, conteudo, mime) {
      const { error } = await sb.storage.from(BUCKET).upload(caminho, conteudo, { contentType: mime, upsert: false });
      // O caminho contém o sha256 do arquivo: se já existe, é exatamente o mesmo conteúdo.
      if (error && !/exists|duplicate/i.test(error.message)) falha("storage", error);
    },

    async registrarAssinatura(a) {
      const { error } = await sb.from("assinaturas").insert(a);
      if (error && (error as { code?: string }).code !== "23505") falha("registrar assinatura", error);
    },

    async usuarioDoJwt(jwt) {
      const { data, error } = await sb.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },

    async papel(userId) {
      const { data, error } = await sb.from("perfis").select("papel").eq("user_id", userId).maybeSingle();
      falha("perfil", error);
      return data?.papel ?? null;
    },

    async convidar(email, nome, papel, redirectTo) {
      const { data, error } = await sb.auth.admin.inviteUserByEmail(email, { redirectTo, data: { nome } });
      falha("convite", error);
      const userId = data.user!.id;
      const { error: e2 } = await sb.from("perfis").upsert({ user_id: userId, email, nome, papel });
      falha("perfil", e2);
      return userId;
    },

    async listarUsuarios() {
      const { data: perfis, error } = await sb.from("perfis").select("user_id, email, nome, papel, criado_em").order("criado_em");
      falha("perfis", error);
      return (perfis ?? []).map((p) => ({ id: p.user_id, email: p.email, nome: p.nome, papel: p.papel, criado_em: p.criado_em }));
    },

    async removerAcesso(userId) {
      // Sem perfil, as policies deixam de liberar qualquer dado na hora (o papel é lido do banco a cada consulta).
      const { error } = await sb.from("perfis").delete().eq("user_id", userId);
      falha("remover perfil", error);
    }
  };
}
