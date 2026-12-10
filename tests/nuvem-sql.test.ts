/**
 * Testa a migração do Supabase num Postgres embutido (PGlite), com um
 * "esqueleto" mínimo do que o Supabase fornece: roles anon/authenticated/
 * service_role, auth.users + auth.uid(), storage.buckets/objects e os
 * privilégios padrão que o Supabase concede em tabelas novas do public.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS = path.join(__dirname, "../supabase/migrations");

const ESQUELETO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;

  grant usage on schema public to anon, authenticated, service_role;
`;

// Projetos antigos expõem tabelas novas automaticamente; os novos podem não expor.
const AUTO_EXPOR = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const U_LEITURA = "11111111-1111-4111-8111-111111111111";
const U_ADMIN = "22222222-2222-4222-8222-222222222222";
const U_SEM_PERFIL = "33333333-3333-4333-8333-333333333333";
const A1 = "aaaaaaaa-0000-4000-8000-000000000001";
const A2 = "aaaaaaaa-0000-4000-8000-000000000002";

for (const autoExpor of [true, false]) describe(autoExpor ? "projeto com auto-exposição" : "projeto sem auto-exposição", () => {
  let db: PGlite;

  /** Executa como um role, opcionalmente "logado" como um usuário. */
  async function como<T>(role: string, sub: string | null, fn: () => Promise<T>): Promise<T> {
    await db.exec(`set role ${role}`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? ""]);
    try { return await fn(); } finally { await db.exec("reset role"); }
  }

  const linha = (id: string, extra: Record<string, unknown> = {}) => ({
    id, nome: "Maria Silva", cpf: "529.982.247-25", telefone: "(11) 98888-7777",
    setor: "Protocolo", motivo: "Entrega de documentos", status: "pendente",
    created_at: "2026-12-07T10:00:00.000Z", updated_at: "2026-12-07T10:00:00.000Z", deleted_at: null, ...extra
  });

  async function sincronizar(linhas: object[], estacao = "pc-1"): Promise<string[]> {
    return como("service_role", null, async () => {
      const r = await db.query<{ sincronizar_atendimentos: string }>(
        "select * from public.sincronizar_atendimentos($1, $2::jsonb)", [estacao, JSON.stringify(linhas)]);
      return r.rows.map((x) => x.sincronizar_atendimentos).sort();
    });
  }

  async function eventos(id: string) {
    const r = await db.query<{ tipo: string }>(
      "select tipo from public.atendimentos_eventos where atendimento_id = $1 order by id", [id]);
    return r.rows.map((x) => x.tipo);
  }

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(ESQUELETO_SUPABASE);
    if (autoExpor) await db.exec(AUTO_EXPOR);
    for (const f of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
      await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), "utf8"));
    }
    await db.exec(`
      insert into auth.users (id, email) values
        ('${U_LEITURA}', 'leitura@x'), ('${U_ADMIN}', 'admin@x'), ('${U_SEM_PERFIL}', 'nada@x');
      insert into public.perfis (user_id, papel) values ('${U_LEITURA}', 'leitura'), ('${U_ADMIN}', 'admin');
    `);
  });

  describe("sincronizar_atendimentos", () => {
    it("insere e registra o evento 'criado'", async () => {
      expect(await sincronizar([linha(A1)])).toEqual([A1]);
      expect(await eventos(A1)).toEqual(["criado"]);
    });

    it("reenvio idêntico é aceito sem criar evento novo", async () => {
      expect(await sincronizar([linha(A1)])).toEqual([A1]);
      expect(await eventos(A1)).toEqual(["criado"]);
    });

    it("versão mais nova concluída gera 'concluido'", async () => {
      await sincronizar([linha(A1, { status: "concluido", updated_at: "2026-12-07T10:05:00Z" })]);
      expect(await eventos(A1)).toEqual(["criado", "concluido"]);
    });

    it("versão antiga não sobrescreve e concluído nunca volta a pendente", async () => {
      expect(await sincronizar([linha(A1, { status: "pendente", updated_at: "2026-12-07T10:01:00Z" })])).toEqual([A1]);
      await sincronizar([linha(A1, { status: "pendente", updated_at: "2026-12-07T11:00:00Z" })]);
      const r = await db.query<{ status: string }>("select status from public.atendimentos where id = $1", [A1]);
      expect(r.rows[0].status).toBe("concluido");
    });

    it("exclusão vira deleted_at + evento 'excluido', e não é desfeita", async () => {
      await sincronizar([linha(A1, { status: "concluido", updated_at: "2026-12-07T12:00:00Z", deleted_at: "2026-12-07T12:00:00Z" })]);
      await sincronizar([linha(A1, { status: "concluido", updated_at: "2026-12-07T13:00:00Z", deleted_at: null })]);
      const r = await db.query<{ deleted_at: unknown }>("select deleted_at from public.atendimentos where id = $1", [A1]);
      expect(r.rows[0].deleted_at).not.toBeNull();
      expect(await eventos(A1)).toContain("excluido");
    });

    it("outro computador não altera o registro", async () => {
      expect(await sincronizar([linha(A1, { nome: "Outro", updated_at: "2026-12-08T00:00:00Z" })], "pc-2")).toEqual([]);
      const r = await db.query<{ nome: string }>("select nome from public.atendimentos where id = $1", [A1]);
      expect(r.rows[0].nome).toBe("Maria Silva");
    });

    it("anon e authenticated não podem chamar a função", async () => {
      for (const role of ["anon", "authenticated"]) {
        await expect(como(role, U_ADMIN, () => db.query("select public.sincronizar_atendimentos('pc-1', '[]'::jsonb)")))
          .rejects.toThrow(/permission denied/);
      }
    });
  });

  describe("histórico protegido", () => {
    it("ninguém apaga atendimento nem altera eventos/assinaturas", async () => {
      await sincronizar([linha(A2)]);
      await como("service_role", null, () => db.query(
        `insert into public.assinaturas (atendimento_id, storage_path, mime, origem, sha256, tamanho, registrada_em)
         values ($1, $2, 'image/png', 'celular', $3, 10, now())`, [A2, `${A2}/x.png`, "a".repeat(64)]));
      expect(await eventos(A2)).toEqual(["criado", "assinatura_recebida"]);

      await expect(db.query("delete from public.atendimentos where id = $1", [A2])).rejects.toThrow(/Histórico protegido/);
      await expect(db.query("update public.atendimentos_eventos set tipo = 'alterado'")).rejects.toThrow(/Histórico protegido/);
      await expect(db.query("delete from public.assinaturas")).rejects.toThrow(/Histórico protegido/);
      await expect(db.query("truncate public.atendimentos_eventos")).rejects.toThrow(/Histórico protegido/);
      await expect(como("service_role", null, () => db.query("delete from public.atendimentos_eventos")))
        .rejects.toThrow(/permission denied|Histórico protegido/);
    });
  });

  describe("painel (RLS)", () => {
    const contar = (role: string, sub: string | null, tabela: string) =>
      como(role, sub, async () => (await db.query<{ n: number }>(`select count(*)::int as n from ${tabela}`)).rows[0].n);

    it("anon não lê nada", async () => {
      await expect(contar("anon", null, "public.atendimentos")).rejects.toThrow(/permission denied/);
    });

    it("usuário sem perfil não vê registros", async () => {
      expect(await contar("authenticated", U_SEM_PERFIL, "public.atendimentos")).toBe(0);
      expect(await contar("authenticated", U_SEM_PERFIL, "public.atendimentos_eventos")).toBe(0);
    });

    it("leitura vê atendimentos, assinaturas e eventos", async () => {
      expect(await contar("authenticated", U_LEITURA, "public.atendimentos")).toBe(2);
      expect(await contar("authenticated", U_LEITURA, "public.assinaturas")).toBe(1);
      expect(await contar("authenticated", U_LEITURA, "public.atendimentos_eventos")).toBeGreaterThan(0);
    });

    it("painel não escreve em atendimentos", async () => {
      await expect(como("authenticated", U_ADMIN, () =>
        db.query("update public.atendimentos set nome = 'x'"))).rejects.toThrow(/permission denied/);
      await expect(como("authenticated", U_ADMIN, () =>
        db.query("insert into public.perfis (user_id, papel) values ($1, 'admin')", [U_SEM_PERFIL]))).rejects.toThrow(/permission denied/);
    });

    it("log de acesso: registra o próprio; só admin lê", async () => {
      await como("authenticated", U_LEITURA, () =>
        db.query("insert into public.acessos_log (acao, atendimento_id) values ('ver_atendimento', $1)", [A2]));
      await expect(como("authenticated", U_SEM_PERFIL, () =>
        db.query("insert into public.acessos_log (acao) values ('exportar_csv')"))).rejects.toThrow(/row-level security/);
      await expect(como("authenticated", U_LEITURA, () =>
        db.query("insert into public.acessos_log (user_id, acao) values ($1, 'exportar_csv')", [U_ADMIN]))).rejects.toThrow(/permission denied/);
      expect(await contar("authenticated", U_LEITURA, "public.acessos_log")).toBe(0);
      expect(await contar("authenticated", U_ADMIN, "public.acessos_log")).toBe(1);
    });

    it("perfis: leitura vê só o próprio, admin vê todos", async () => {
      expect(await contar("authenticated", U_LEITURA, "public.perfis")).toBe(1);
      expect(await contar("authenticated", U_ADMIN, "public.perfis")).toBe(2);
    });

    it("funções internas não são chamáveis pelo painel", async () => {
      await expect(como("authenticated", U_ADMIN, () =>
        db.query("select private.bloquear_alteracao()"))).rejects.toThrow(/permission denied|trigger/);
    });
  });

  describe("site web: recepção, autoria e sessões do QR", () => {
    const A3 = "aaaaaaaa-0000-4000-8000-000000000003";
    const A4 = "aaaaaaaa-0000-4000-8000-000000000004";
    const tok = (c: string) => c.repeat(64);
    const futuro = () => new Date(Date.now() + 5 * 60_000).toISOString();

    const sr = <T>(sql: string, params: unknown[] = []) =>
      como("service_role", null, async () => (await db.query<T>(sql, params)).rows);

    const criarSessao = async (id: string, t: string, expira = futuro(), por: string | null = U_ADMIN) =>
      (await sr<{ r: string }>("select public.criar_sessao_assinatura($1, $2, $3, $4) as r", [id, t, expira, por]))[0].r;
    const lerSessao = async (t: string) =>
      (await sr<{ r: any }>("select public.ler_sessao_assinatura($1) as r", [t]))[0].r;
    const concluir = async (t: string, arqSha = "b".repeat(64)) =>
      (await sr<{ r: any }>("select public.concluir_sessao_assinatura($1, $2, 'image/png', $3, 100) as r",
        [t, `x/${arqSha}.png`, arqSha]))[0].r;

    it("papel 'recepcao' é aceito; papéis desconhecidos não", async () => {
      await db.exec(`insert into auth.users (id, email) values ('44444444-4444-4444-8444-444444444444', 'rec@x')`);
      await db.exec(`insert into public.perfis (user_id, papel) values ('44444444-4444-4444-8444-444444444444', 'recepcao')`);
      await expect(db.exec(`update public.perfis set papel = 'dono' where user_id = '44444444-4444-4444-8444-444444444444'`))
        .rejects.toThrow(/check/);
      expect(await contarComo("44444444-4444-4444-8444-444444444444")).toBeGreaterThan(0);
    });

    async function contarComo(sub: string) {
      return como("authenticated", sub, async () =>
        (await db.query<{ n: number }>("select count(*)::int as n from public.atendimentos")).rows[0].n);
    }

    it("sincronizar grava quem criou e quem alterou; isso entra no histórico", async () => {
      await como("service_role", null, () => db.query(
        "select public.sincronizar_atendimentos($1, $2::jsonb, $3)", ["pc-1", JSON.stringify([linha(A3)]), U_LEITURA]));
      await como("service_role", null, () => db.query(
        "select public.sincronizar_atendimentos($1, $2::jsonb, $3)",
        ["pc-1", JSON.stringify([linha(A3, { motivo: "Outro", updated_at: "2026-12-07T10:10:00Z" })]), U_ADMIN]));
      const r = await db.query<{ criado_por: string; atualizado_por: string }>(
        "select criado_por, atualizado_por from public.atendimentos where id = $1", [A3]);
      expect(r.rows[0]).toEqual({ criado_por: U_LEITURA, atualizado_por: U_ADMIN });
      const ev = await db.query<{ dados: any }>(
        "select dados from public.atendimentos_eventos where atendimento_id = $1 and tipo = 'alterado'", [A3]);
      expect(ev.rows[0].dados.atualizado_por).toBe(U_ADMIN);
    });

    it("sessão: cria, lê, e um QR novo cancela o anterior", async () => {
      expect(await criarSessao(A3, tok("1"))).toBe("ok");
      const s = await lerSessao(tok("1"));
      expect(s).toMatchObject({ atendimento_id: A3, nome: "Maria Silva", cpf: "529.982.247-25", setor: "Protocolo" });

      expect(await criarSessao(A3, tok("2"))).toBe("ok");
      expect(await lerSessao(tok("1"))).toEqual({ erro: "invalida" });
      expect((await lerSessao(tok("2"))).atendimento_id).toBe(A3);
    });

    it("sessão vencida ou inexistente é inválida", async () => {
      expect(await criarSessao(A3, tok("3"), "2020-01-01T00:00:00Z")).toBe("ok");
      expect(await lerSessao(tok("3"))).toEqual({ erro: "invalida" });
      expect(await concluir(tok("3"))).toEqual({ erro: "invalida" });
      expect(await lerSessao(tok("f"))).toEqual({ erro: "invalida" });
      expect(await criarSessao("aaaaaaaa-0000-4000-8000-0000000000ff", tok("4"))).toBe("nao_encontrado");
    });

    it("concluir registra assinatura, conclui com autoria e é de uso único", async () => {
      expect(await criarSessao(A3, tok("5"), futuro(), U_ADMIN)).toBe("ok");
      const r = await concluir(tok("5"));
      expect(r).toEqual({ ok: true, atendimento_id: A3 });

      const a = await db.query<{ status: string; atualizado_por: string }>(
        "select status, atualizado_por from public.atendimentos where id = $1", [A3]);
      expect(a.rows[0]).toEqual({ status: "concluido", atualizado_por: U_ADMIN });
      const ass = await db.query<{ origem: string }>("select origem from public.assinaturas where atendimento_id = $1", [A3]);
      expect(ass.rows.map((x) => x.origem)).toEqual(["celular"]);
      const ev = await eventos(A3);
      expect(ev).toContain("concluido");
      expect(ev).toContain("assinatura_recebida");

      expect(await concluir(tok("5"), "c".repeat(64))).toEqual({ erro: "ja_assinado" });
      expect(await lerSessao(tok("5"))).toEqual({ erro: "ja_assinado" });
      expect(await criarSessao(A3, tok("6"))).toBe("ja_assinado");
    });

    it("atendimento excluído não aceita QR", async () => {
      await sincronizar([linha(A4)]);
      expect(await criarSessao(A4, tok("7"))).toBe("ok");
      await sincronizar([linha(A4, { updated_at: "2026-12-07T11:00:00Z", deleted_at: "2026-12-07T11:00:00Z" })]);
      expect(await lerSessao(tok("7"))).toEqual({ erro: "invalida" });
      expect(await concluir(tok("7"))).toEqual({ erro: "invalida" });
      expect(await criarSessao(A4, tok("8"))).toBe("nao_encontrado");
    });

    it("site (authenticated) e anon não tocam nas sessões nem nas funções", async () => {
      for (const role of ["anon", "authenticated"]) {
        await expect(como(role, U_ADMIN, () => db.query("select * from public.sessoes_assinatura")))
          .rejects.toThrow(/permission denied/);
        await expect(como(role, U_ADMIN, () => db.query("select public.ler_sessao_assinatura($1)", [tok("2")])))
          .rejects.toThrow(/permission denied/);
        await expect(como(role, U_ADMIN, () => db.query(
          "select public.criar_sessao_assinatura($1, $2, now(), null)", [A3, tok("9")]))).rejects.toThrow(/permission denied/);
        await expect(como(role, U_ADMIN, () => db.query(
          "select public.concluir_sessao_assinatura($1, 'x', 'image/png', $2, 1)", [tok("2"), tok("a")]))).rejects.toThrow(/permission denied/);
        await expect(como(role, U_ADMIN, () => db.query(
          "select public.sincronizar_atendimentos('pc-1', '[]'::jsonb, null)"))).rejects.toThrow(/permission denied/);
      }
    });

    it("toda mudança avança recebido_em (cursor da busca incremental do site)", async () => {
      const A5 = "aaaaaaaa-0000-4000-8000-000000000005";
      const recebido = async () =>
        (await db.query<{ r: Date }>("select recebido_em as r from public.atendimentos where id = $1", [A5])).rows[0].r.getTime();
      const envelhecer = () => db.query("update public.atendimentos set recebido_em = '2000-01-01' where id = $1", [A5]);
      const ANO_2000 = Date.parse("2000-01-01T00:00:00Z");

      await sincronizar([linha(A5)]);
      await envelhecer();
      await sincronizar([linha(A5, { motivo: "Outro", updated_at: "2026-12-07T10:05:00Z" })]);
      expect(await recebido()).toBeGreaterThan(ANO_2000);

      await envelhecer();
      expect(await criarSessao(A5, tok("d"))).toBe("ok");
      expect(await concluir(tok("d"), "d".repeat(64))).toEqual({ ok: true, atendimento_id: A5 });
      expect(await recebido()).toBeGreaterThan(ANO_2000); // assinatura pelo celular

      await envelhecer();
      // A assinatura gravou updated_at = now(); a exclusão precisa ser mais nova para valer.
      const depois = new Date(Date.now() + 60_000).toISOString();
      await sincronizar([linha(A5, { status: "concluido", updated_at: depois, deleted_at: depois })]);
      const del = await db.query<{ d: Date | null }>("select deleted_at as d from public.atendimentos where id = $1", [A5]);
      expect(del.rows[0].d).not.toBeNull();
      expect(await recebido()).toBeGreaterThan(ANO_2000); // exclusão também precisa chegar ao site

      const idx = await db.query("select 1 from pg_indexes where indexname = 'atendimentos_recebido_em_idx'");
      expect(idx.rows).toHaveLength(1);
    });

    it("log aceita 'exportar_pdf'", async () => {
      await como("authenticated", U_LEITURA, () => db.query("insert into public.acessos_log (acao) values ('exportar_pdf')"));
    });
  });
});
