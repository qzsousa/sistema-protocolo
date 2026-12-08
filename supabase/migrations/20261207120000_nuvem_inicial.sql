-- =====================================================================
-- Sistema Protocolo · URE Leste 3 — banco na nuvem (Supabase)
--
-- Quem escreve: só a API do Render (role service_role), recebendo os
-- dados do app .exe. O painel web (role authenticated) apenas lê.
-- Nada é apagado: exclusão no app vira deleted_at, e toda mudança gera
-- uma linha em atendimentos_eventos (somente inserção).
-- =====================================================================

create schema if not exists private;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table public.atendimentos (
  id          uuid primary key,               -- gerado no app (UUID), torna o envio idempotente
  estacao_id  text not null,                  -- computador que registrou
  nome        text not null,
  cpf         text not null,
  telefone    text not null,
  setor       text,
  motivo      text,
  status      text not null check (status in ('pendente', 'concluido')),
  created_at  timestamptz not null,           -- hora do registro no computador
  updated_at  timestamptz not null,           -- última alteração no computador
  deleted_at  timestamptz,                    -- excluído no app (continua guardado aqui)
  recebido_em timestamptz not null default now() -- última vez que a nuvem recebeu este registro
);

create index atendimentos_created_at_idx on public.atendimentos (created_at desc);
create index atendimentos_cpf_idx on public.atendimentos (cpf);

-- Cada arquivo de assinatura recebido (imagem do celular ou PDF/foto anexado).
-- Um novo anexo não substitui o anterior: os dois ficam registrados.
create table public.assinaturas (
  id             bigint generated always as identity primary key,
  atendimento_id uuid not null references public.atendimentos (id),
  storage_path   text not null unique,         -- caminho no bucket "assinaturas"
  mime           text not null check (mime in ('image/png', 'image/jpeg', 'application/pdf')),
  origem         text not null check (origem in ('celular', 'anexo', 'desconhecida')),
  sha256         text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  tamanho        bigint not null check (tamanho > 0),
  registrada_em  timestamptz not null,         -- hora em que foi gravada no computador
  recebido_em    timestamptz not null default now(),
  unique (atendimento_id, sha256)
);

-- Linha do tempo de auditoria. Preenchida só por triggers; nunca muda.
create table public.atendimentos_eventos (
  id             bigint generated always as identity primary key,
  atendimento_id uuid not null references public.atendimentos (id),
  tipo           text not null check (tipo in ('criado', 'alterado', 'concluido', 'excluido', 'assinatura_recebida')),
  dados          jsonb not null,               -- retrato do registro naquele momento
  ocorrido_em    timestamptz not null default now()
);

create index atendimentos_eventos_atendimento_idx on public.atendimentos_eventos (atendimento_id, ocorrido_em);
create index assinaturas_atendimento_idx on public.assinaturas (atendimento_id);

-- Quem pode entrar no painel web e com qual papel.
create table public.perfis (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  email     text,
  nome      text,
  papel     text not null check (papel in ('leitura', 'admin')),
  criado_em timestamptz not null default now()
);

-- Registro do que foi consultado/exportado no painel (LGPD).
create table public.acessos_log (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid() references auth.users (id),
  acao           text not null check (acao in ('ver_atendimento', 'ver_assinatura', 'exportar_csv', 'imprimir')),
  atendimento_id uuid references public.atendimentos (id),
  detalhes       jsonb,
  ocorrido_em    timestamptz not null default now()
);

create index acessos_log_ocorrido_idx on public.acessos_log (ocorrido_em desc);
create index acessos_log_user_idx on public.acessos_log (user_id);
create index acessos_log_atendimento_idx on public.acessos_log (atendimento_id);

-- ---------------------------------------------------------------------
-- Auditoria: eventos automáticos e bloqueio de apagar/alterar histórico
-- ---------------------------------------------------------------------

create or replace function private.registrar_evento_atendimento()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tipo text;
begin
  if tg_op = 'INSERT' then
    v_tipo := 'criado';
  elsif new.deleted_at is not null and old.deleted_at is null then
    v_tipo := 'excluido';
  elsif new.status = 'concluido' and old.status <> 'concluido' then
    v_tipo := 'concluido';
  elsif (new.nome, new.cpf, new.telefone, new.setor, new.motivo)
        is distinct from (old.nome, old.cpf, old.telefone, old.setor, old.motivo) then
    v_tipo := 'alterado';
  else
    return new; -- reenvio sem mudança real: não polui o histórico
  end if;

  insert into public.atendimentos_eventos (atendimento_id, tipo, dados)
  values (new.id, v_tipo, to_jsonb(new));
  return new;
end;
$$;

create trigger atendimentos_evento
after insert or update on public.atendimentos
for each row execute function private.registrar_evento_atendimento();

create or replace function private.registrar_evento_assinatura()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.atendimentos_eventos (atendimento_id, tipo, dados)
  values (new.atendimento_id, 'assinatura_recebida', to_jsonb(new));
  return new;
end;
$$;

create trigger assinaturas_evento
after insert on public.assinaturas
for each row execute function private.registrar_evento_assinatura();

create or replace function private.bloquear_alteracao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Histórico protegido: % em %.% não é permitido', tg_op, tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

-- Atendimentos podem ser atualizados (pela API), mas nunca apagados.
create trigger atendimentos_sem_delete
before delete on public.atendimentos
for each row execute function private.bloquear_alteracao();
create trigger atendimentos_sem_truncate
before truncate on public.atendimentos
for each statement execute function private.bloquear_alteracao();

-- Assinaturas, eventos e log de acesso: somente inserção.
create trigger assinaturas_somente_insercao
before update or delete on public.assinaturas
for each row execute function private.bloquear_alteracao();
create trigger assinaturas_sem_truncate
before truncate on public.assinaturas
for each statement execute function private.bloquear_alteracao();

create trigger eventos_somente_insercao
before update or delete on public.atendimentos_eventos
for each row execute function private.bloquear_alteracao();
create trigger eventos_sem_truncate
before truncate on public.atendimentos_eventos
for each statement execute function private.bloquear_alteracao();

create trigger acessos_somente_insercao
before update or delete on public.acessos_log
for each row execute function private.bloquear_alteracao();
create trigger acessos_sem_truncate
before truncate on public.acessos_log
for each statement execute function private.bloquear_alteracao();

-- ---------------------------------------------------------------------
-- Envio do app: upsert em lote chamado pela API
-- ---------------------------------------------------------------------

-- Grava/atualiza um lote vindo do computador e devolve os ids aceitos.
-- Regras: só aplica se a versão recebida for mais nova; "concluido" nunca
-- volta a "pendente"; um registro excluído nunca é "desexcluído"; um
-- computador não altera registro de outro.
create or replace function public.sincronizar_atendimentos(p_estacao_id text, p_linhas jsonb)
returns setof uuid
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(p_linhas) <> 'array' then
    raise exception 'p_linhas deve ser um array' using errcode = 'invalid_parameter_value';
  end if;

  return query
  with entrada as (
    select distinct on (x.id) x.*
    from jsonb_to_recordset(p_linhas) as x(
      id uuid, nome text, cpf text, telefone text, setor text, motivo text,
      status text, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz
    )
    order by x.id, x.updated_at desc
  ),
  gravados as (
    insert into public.atendimentos as a
      (id, estacao_id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at)
    select id, p_estacao_id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at
    from entrada
    on conflict (id) do update set
      nome        = excluded.nome,
      cpf         = excluded.cpf,
      telefone    = excluded.telefone,
      setor       = excluded.setor,
      motivo      = excluded.motivo,
      status      = case when a.status = 'concluido' then 'concluido' else excluded.status end,
      updated_at  = excluded.updated_at,
      deleted_at  = coalesce(a.deleted_at, excluded.deleted_at),
      recebido_em = now()
    where excluded.updated_at > a.updated_at
      and a.estacao_id = excluded.estacao_id
    returning a.id
  )
  -- Também conta como aceito o que a nuvem já tinha igual ou mais novo
  -- (reenvio após queda de conexão), para o app parar de reenviar.
  select g.id from gravados g
  union
  select e.id
  from entrada e
  join public.atendimentos a on a.id = e.id
  where a.estacao_id = p_estacao_id and a.updated_at >= e.updated_at;
end;
$$;

-- ---------------------------------------------------------------------
-- Papel do usuário do painel
-- ---------------------------------------------------------------------

-- SECURITY DEFINER para poder ler "perfis" dentro das policies sem
-- recursão de RLS. Fica no schema private (não exposto pela API) e só
-- devolve o papel de quem está logado.
create or replace function private.papel_atual()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.papel from public.perfis p where p.user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Permissões (o Supabase concede tudo a anon/authenticated por padrão)
-- ---------------------------------------------------------------------

revoke all on public.atendimentos, public.assinaturas, public.atendimentos_eventos,
              public.perfis, public.acessos_log
  from anon, authenticated;

revoke all on function public.sincronizar_atendimentos(text, jsonb) from public, anon, authenticated;
grant execute on function public.sincronizar_atendimentos(text, jsonb) to service_role;

revoke all on function private.papel_atual() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.papel_atual() to authenticated;

revoke all on function private.registrar_evento_atendimento(), private.registrar_evento_assinatura(),
                       private.bloquear_alteracao()
  from public, anon, authenticated;

-- Painel: somente leitura.
grant select on public.atendimentos, public.assinaturas, public.atendimentos_eventos,
                public.perfis, public.acessos_log
  to authenticated;
grant insert (acao, atendimento_id, detalhes) on public.acessos_log to authenticated;

-- API (service_role ignora RLS, mas não ignora GRANT nem triggers).
-- Concessões explícitas: projetos novos podem não expor tabelas automaticamente.
revoke all on public.atendimentos, public.assinaturas, public.atendimentos_eventos,
              public.perfis, public.acessos_log
  from service_role;
grant select, insert, update on public.atendimentos to service_role;
grant select, insert on public.assinaturas, public.atendimentos_eventos to service_role;
grant select on public.acessos_log to service_role;
grant select, insert, update, delete on public.perfis to service_role;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------

alter table public.atendimentos enable row level security;
alter table public.assinaturas enable row level security;
alter table public.atendimentos_eventos enable row level security;
alter table public.perfis enable row level security;
alter table public.acessos_log enable row level security;

create policy "painel le atendimentos" on public.atendimentos
  for select to authenticated
  using ((select private.papel_atual()) is not null);

create policy "painel le assinaturas" on public.assinaturas
  for select to authenticated
  using ((select private.papel_atual()) is not null);

create policy "painel le eventos" on public.atendimentos_eventos
  for select to authenticated
  using ((select private.papel_atual()) is not null);

create policy "ve o proprio perfil; admin ve todos" on public.perfis
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.papel_atual()) = 'admin');

create policy "registra o proprio acesso" on public.acessos_log
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.papel_atual()) is not null);

create policy "admin le o log de acessos" on public.acessos_log
  for select to authenticated
  using ((select private.papel_atual()) = 'admin');

-- ---------------------------------------------------------------------
-- Storage: bucket privado das assinaturas
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assinaturas', 'assinaturas', false, 15728640, array['image/png', 'image/jpeg', 'application/pdf'])
on conflict (id) do nothing;

-- O painel só lê (gera link temporário). Upload é feito pela API com service_role.
create policy "painel le arquivos de assinatura" on storage.objects
  for select to authenticated
  using (bucket_id = 'assinaturas' and (select private.papel_atual()) is not null);
