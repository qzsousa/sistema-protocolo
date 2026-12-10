-- =====================================================================
-- Sistema Protocolo · versão web
--
-- A recepção passa a usar o site (login do Supabase) em vez do app .exe.
-- Quem escreve continua sendo só a API do Render (service_role):
--   * papel "recepcao": cadastra, gera QR, anexa e exclui (via API);
--   * sessões de assinatura saem da memória do .exe e vêm para o banco,
--     para o celular assinar pela internet (não mais pelo Wi-Fi local);
--   * cada registro guarda quem criou e quem alterou por último.
-- O app .exe (token da estação) continua funcionando durante a transição.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Papéis e log de acessos
-- ---------------------------------------------------------------------

alter table public.perfis drop constraint if exists perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in ('leitura', 'recepcao', 'admin'));

alter table public.acessos_log drop constraint if exists acessos_log_acao_check;
alter table public.acessos_log add constraint acessos_log_acao_check
  check (acao in ('ver_atendimento', 'ver_assinatura', 'exportar_csv', 'exportar_pdf', 'imprimir'));

-- ---------------------------------------------------------------------
-- Autoria (entra também no retrato de atendimentos_eventos)
-- ---------------------------------------------------------------------

alter table public.atendimentos add column if not exists criado_por uuid references auth.users (id);
alter table public.atendimentos add column if not exists atualizado_por uuid references auth.users (id);

-- ---------------------------------------------------------------------
-- Sincronização: agora também do site, com o usuário que enviou
-- ---------------------------------------------------------------------

drop function if exists public.sincronizar_atendimentos(text, jsonb);

create or replace function public.sincronizar_atendimentos(p_estacao_id text, p_linhas jsonb, p_usuario uuid default null)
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
      (id, estacao_id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at,
       criado_por, atualizado_por)
    select id, p_estacao_id, nome, cpf, telefone, setor, motivo, status, created_at, updated_at, deleted_at,
           p_usuario, p_usuario
    from entrada
    on conflict (id) do update set
      nome           = excluded.nome,
      cpf            = excluded.cpf,
      telefone       = excluded.telefone,
      setor          = excluded.setor,
      motivo         = excluded.motivo,
      status         = case when a.status = 'concluido' then 'concluido' else excluded.status end,
      updated_at     = excluded.updated_at,
      deleted_at     = coalesce(a.deleted_at, excluded.deleted_at),
      atualizado_por = excluded.atualizado_por,
      recebido_em    = now()
    where excluded.updated_at > a.updated_at
      and a.estacao_id = excluded.estacao_id
    returning a.id
  )
  select g.id from gravados g
  union
  select e.id
  from entrada e
  join public.atendimentos a on a.id = e.id
  where a.estacao_id = p_estacao_id and a.updated_at >= e.updated_at;
end;
$$;

revoke all on function public.sincronizar_atendimentos(text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.sincronizar_atendimentos(text, jsonb, uuid) to service_role;

-- ---------------------------------------------------------------------
-- Sessões de assinatura pelo celular (QR code)
-- ---------------------------------------------------------------------

-- O token vai no QR; aqui fica só o sha256 dele. Vale 5 minutos e uma vez.
create table public.sessoes_assinatura (
  token_sha256   text primary key check (token_sha256 ~ '^[0-9a-f]{64}$'),
  atendimento_id uuid not null references public.atendimentos (id),
  criada_por     uuid references auth.users (id),
  criada_em      timestamptz not null default now(),
  expira_em      timestamptz not null,
  usada_em       timestamptz,
  cancelada_em   timestamptz
);

create index sessoes_assinatura_atendimento_idx on public.sessoes_assinatura (atendimento_id);

alter table public.sessoes_assinatura enable row level security;
revoke all on public.sessoes_assinatura from anon, authenticated, service_role;
grant select, insert, update, delete on public.sessoes_assinatura to service_role;

-- Cria uma sessão nova para o atendimento e cancela as anteriores (só o QR mais novo vale).
-- Retorna 'ok', 'nao_encontrado' ou 'ja_assinado'.
create or replace function public.criar_sessao_assinatura(
  p_atendimento_id uuid, p_token_sha256 text, p_expira_em timestamptz, p_usuario uuid default null)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
begin
  select a.status into v_status
  from public.atendimentos a
  where a.id = p_atendimento_id and a.deleted_at is null
  for update;

  if not found then return 'nao_encontrado'; end if;
  if v_status = 'concluido' then return 'ja_assinado'; end if;

  update public.sessoes_assinatura
  set cancelada_em = now()
  where atendimento_id = p_atendimento_id and usada_em is null and cancelada_em is null;

  -- Faxina: sessões vencidas há mais de um dia não servem para nada.
  delete from public.sessoes_assinatura where expira_em < now() - interval '1 day';

  insert into public.sessoes_assinatura (token_sha256, atendimento_id, criada_por, expira_em)
  values (p_token_sha256, p_atendimento_id, p_usuario, p_expira_em);
  return 'ok';
end;
$$;

-- Dados que o celular mostra. Retorna {erro} ou {atendimento_id, expira_em, nome, cpf, ...}.
create or replace function public.ler_sessao_assinatura(p_token_sha256 text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v record;
begin
  select s.atendimento_id, s.expira_em, s.usada_em, s.cancelada_em,
         a.nome, a.cpf, a.telefone, a.setor, a.motivo, a.status, a.deleted_at
  into v
  from public.sessoes_assinatura s
  join public.atendimentos a on a.id = s.atendimento_id
  where s.token_sha256 = p_token_sha256;

  if not found or v.cancelada_em is not null or v.deleted_at is not null or v.expira_em < now() then
    return jsonb_build_object('erro', 'invalida');
  end if;
  if v.usada_em is not null or v.status = 'concluido' then
    return jsonb_build_object('erro', 'ja_assinado');
  end if;

  return jsonb_build_object(
    'atendimento_id', v.atendimento_id, 'expira_em', v.expira_em,
    'nome', v.nome, 'cpf', v.cpf, 'telefone', v.telefone, 'setor', v.setor, 'motivo', v.motivo);
end;
$$;

-- Registra a assinatura enviada pelo celular e conclui o atendimento, tudo de uma vez.
-- O arquivo já foi gravado no Storage pela API. Retorna {erro} ou {ok, atendimento_id}.
create or replace function public.concluir_sessao_assinatura(
  p_token_sha256 text, p_storage_path text, p_mime text, p_sha256 text, p_tamanho bigint)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  s public.sessoes_assinatura;
  v_status text;
begin
  select * into s from public.sessoes_assinatura where token_sha256 = p_token_sha256 for update;
  if not found or s.cancelada_em is not null or s.expira_em < now() then
    return jsonb_build_object('erro', 'invalida');
  end if;
  if s.usada_em is not null then
    return jsonb_build_object('erro', 'ja_assinado');
  end if;

  select a.status into v_status
  from public.atendimentos a
  where a.id = s.atendimento_id and a.deleted_at is null
  for update;
  if not found then return jsonb_build_object('erro', 'invalida'); end if;
  if v_status = 'concluido' then return jsonb_build_object('erro', 'ja_assinado'); end if;

  insert into public.assinaturas (atendimento_id, storage_path, mime, origem, sha256, tamanho, registrada_em)
  values (s.atendimento_id, p_storage_path, p_mime, 'celular', p_sha256, p_tamanho, now())
  on conflict (atendimento_id, sha256) do nothing;

  update public.atendimentos
  set status = 'concluido', updated_at = now(), atualizado_por = s.criada_por, recebido_em = now()
  where id = s.atendimento_id;

  -- Uso único: esta e qualquer outra sessão do mesmo atendimento deixam de valer.
  update public.sessoes_assinatura set usada_em = now() where token_sha256 = p_token_sha256;
  update public.sessoes_assinatura set cancelada_em = now()
  where atendimento_id = s.atendimento_id and token_sha256 <> p_token_sha256
    and usada_em is null and cancelada_em is null;

  return jsonb_build_object('ok', true, 'atendimento_id', s.atendimento_id);
end;
$$;

revoke all on function public.criar_sessao_assinatura(uuid, text, timestamptz, uuid),
                       public.ler_sessao_assinatura(text),
                       public.concluir_sessao_assinatura(text, text, text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.criar_sessao_assinatura(uuid, text, timestamptz, uuid),
                          public.ler_sessao_assinatura(text),
                          public.concluir_sessao_assinatura(text, text, text, text, bigint)
  to service_role;

-- Busca incremental do site: "o que a nuvem recebeu desde a última consulta".
create index if not exists atendimentos_recebido_em_idx on public.atendimentos (recebido_em);
