-- Questões IF — acesso por plano (Treino / Autônomo / Completo)
-- Migration proposta em 24/12/2026. Revisar e testar antes de aplicar em produção.
--
-- O que esta migration faz:
--   1. Mantém profiles como identidade/papel e impede aluno de se promover.
--   2. Cria planos, matriculas, codigos_ativacao e auditoria de matrículas.
--   3. Cria meu_acesso(), tem_recurso(), resgate e liberação manual por RPC.
--   4. Ativa RLS nas tabelas novas: aluno lê só a própria matrícula; equipe gerencia.
--
-- Conferida contra os SQLs públicos do repositório em 24/12/2026:
-- profiles já tem nome, email, is_professor e ativo; questoes tem correta.
--
-- O que ela NÃO faz sozinha:
--   - Não troca ainda a política atual de questoes ("Aluno ativo ou professor
--     pode ler questões"), para não derrubar aluno antigo antes do backfill.
--   - Não esconde gabarito de consulta direta nem protege rotas de API do Next.
--   A troca da porteira de questoes está no arquivo 02, para rodar depois de
--   criar as matrículas dos alunos atuais e ajustar o app/API.
--
-- Antes de rodar: faça backup/export do Supabase e teste com usuários falsos.

begin;

-- ---------------------------------------------------------------------------
-- 1. Profiles: papel, dados mínimos e proteção contra autopromoção
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists nome text,
  add column if not exists email text,
  add column if not exists role text,
  add column if not exists is_professor boolean not null default false,
  add column if not exists ativo boolean default false,
  add column if not exists instituto_alvo text,
  add column if not exists ano_prova integer,
  add column if not exists atualizado_em timestamptz not null default now();

update public.profiles p
set email = u.email
from auth.users u
where p.id = u.id
  and p.email is null;

update public.profiles
set role = case lower(btrim(role))
  when 'teacher' then 'professor'
  when 'professora' then 'professor'
  when 'student' then 'aluno'
  when 'administrador' then 'admin'
  when 'administrator' then 'admin'
  else lower(btrim(role))
end
where role is not null and btrim(role) <> '';

update public.profiles
set role = 'aluno'
where role is null or btrim(role) = '';

-- Compatibilidade com o modelo atual: quem já era professor aprovado continua equipe.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'is_professor'
  ) then
    execute $sql$
      update public.profiles
      set role = 'professor'
      where coalesce(is_professor, false) = true
        and role = 'aluno'
    $sql$;
  end if;
end
$$;

alter table public.profiles
  alter column role set default 'aluno',
  alter column role set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('aluno', 'professor', 'admin'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_ano_prova_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_ano_prova_check
      check (ano_prova is null or ano_prova between 2025 and 2100);
  end if;
end
$$;

create or replace function public.proteger_campos_privilegiados_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_role text;
  v_privilegiado boolean;
  v_old jsonb;
  v_new jsonb;
  v_campo text;
begin
  -- Não usar current_user aqui: dentro de função SECURITY DEFINER ele vira o dono.
  -- SQL Editor/Table Editor entram como postgres/supabase_admin; service_role vem no JWT.
  v_privilegiado := session_user in ('postgres', 'supabase_admin')
    or coalesce(auth.role(), '') = 'service_role';

  if not v_privilegiado and auth.uid() is not null then
    select p.role into v_actor_role
    from public.profiles p
    where p.id = auth.uid();
    v_privilegiado := coalesce(v_actor_role = 'admin', false);
  end if;

  if tg_op = 'INSERT' then
    if not v_privilegiado then
      new.role := 'aluno';
      if to_jsonb(new) ? 'is_professor' then
        new := jsonb_populate_record(new, jsonb_build_object('is_professor', false));
      end if;
    elsif to_jsonb(new) ? 'is_professor' then
      new := jsonb_populate_record(
        new,
        jsonb_build_object('is_professor', new.role in ('professor', 'admin'))
      );
    end if;
    return new;
  end if;

  -- UPDATE
  if not v_privilegiado then
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.email is distinct from old.email then
      raise exception 'Aluno não pode alterar id, e-mail ou papel do próprio perfil.';
    end if;

    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    foreach v_campo in array array['is_professor', 'ativo', 'is_admin', 'admin'] loop
      if (v_old ? v_campo)
         and (v_new -> v_campo) is distinct from (v_old -> v_campo) then
        -- ativo é espelho da matrícula: as RPCs podem sincronizar para o valor
        -- correto, mas aluno não pode se ativar sem matrícula vigente.
        if v_campo = 'ativo'
           and coalesce(new.ativo, false) = (
             new.role in ('professor', 'admin')
             or exists (
               select 1
               from public.matriculas m
               where m.user_id = new.id
                 and m.status = 'ativa'
                 and m.fim_em > now()
             )
           ) then
          continue;
        end if;
        raise exception 'Aluno não pode alterar o campo privilegiado %.', v_campo;
      end if;
    end loop;
  end if;

  -- Mantém is_professor como espelho de role para o app atual.
  if to_jsonb(new) ? 'is_professor' then
    if new.role is distinct from old.role then
      new := jsonb_populate_record(
        new,
        jsonb_build_object('is_professor', new.role in ('professor', 'admin'))
      );
    elsif (to_jsonb(new) -> 'is_professor') is distinct from (to_jsonb(old) -> 'is_professor') then
      -- Fluxo antigo de aprovação no Table Editor: ligar is_professor promove;
      -- desligar remove o papel de professor.
      if coalesce((to_jsonb(new) ->> 'is_professor')::boolean, false) then
        if new.role = 'aluno' then
          new.role := 'professor';
        end if;
      elsif new.role in ('professor', 'admin') then
        new.role := 'aluno';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_10_proteger_privilegiados on public.profiles;
create trigger profiles_10_proteger_privilegiados
before insert or update on public.profiles
for each row execute function public.proteger_campos_privilegiados_profile();

-- A proteção antiga restaurava ativo/email/is_professor e impediria a
-- sincronização de ativo pelas RPCs de matrícula. A nova é mais completa.
drop trigger if exists protect_profile_fields_trigger on public.profiles;

create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists profiles_90_tocar_atualizado_em on public.profiles;
create trigger profiles_90_tocar_atualizado_em
before update on public.profiles
for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------------------
-- 2. Planos e matrículas
-- ---------------------------------------------------------------------------

create table if not exists public.planos (
  codigo text primary key
    check (codigo in ('treino', 'autonomo', 'completo')),
  nome text not null,
  nivel integer not null unique check (nivel between 1 and 3),
  descricao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

insert into public.planos (codigo, nome, nivel, descricao)
values
  ('treino', 'Treino', 1, 'Banco de questões, treino e histórico básico.'),
  ('autonomo', 'Autônomo', 2, 'Treino + simulado, relatório, cronograma e aulas gravadas.'),
  ('completo', 'Completo', 3, 'Autônomo + correção ao vivo e acompanhamento.')
on conflict (codigo) do update
set nome = excluded.nome,
    nivel = excluded.nivel,
    descricao = excluded.descricao,
    ativo = true,
    atualizado_em = now();

create table if not exists public.matriculas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  plano_codigo text not null references public.planos(codigo),
  status text not null default 'pendente'
    check (status in ('pendente', 'ativa', 'suspensa', 'cancelada', 'expirada', 'reembolsada')),
  inicio_em timestamptz,
  fim_em timestamptz,
  cancelada_em timestamptz,
  origem text not null default 'manual'
    check (origem in ('manual', 'hotmart', 'importacao')),
  email_comprador text,
  hotmart_transacao_id text,
  hotmart_assinatura_id text,
  observacoes text,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (inicio_em is null or fim_em is null or fim_em > inicio_em),
  check (
    status <> 'ativa'
    or (user_id is not null and inicio_em is not null and fim_em is not null)
  )
);

create index if not exists matriculas_user_status_fim_idx
  on public.matriculas (user_id, status, fim_em desc);

create index if not exists matriculas_plano_status_idx
  on public.matriculas (plano_codigo, status);

create unique index if not exists matriculas_hotmart_transacao_uidx
  on public.matriculas (hotmart_transacao_id)
  where hotmart_transacao_id is not null;

create table if not exists public.codigos_ativacao (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas(id) on delete cascade,
  codigo_hash text not null unique,
  email_comprador text,
  expira_em timestamptz not null default (now() + interval '30 days'),
  usado_por uuid references auth.users(id) on delete set null,
  usado_em timestamptz,
  revogado_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  check ((usado_por is null) = (usado_em is null))
);

create unique index if not exists codigos_ativacao_um_aberto_por_matricula_uidx
  on public.codigos_ativacao (matricula_id)
  where usado_em is null and revogado_em is null;

create table if not exists public.matriculas_eventos (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas(id) on delete cascade,
  ator_id uuid references auth.users(id) on delete set null,
  acao text not null,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create index if not exists matriculas_eventos_matricula_idx
  on public.matriculas_eventos (matricula_id, criado_em desc);

drop trigger if exists planos_tocar_atualizado_em on public.planos;
create trigger planos_tocar_atualizado_em
before update on public.planos
for each row execute function public.tocar_atualizado_em();

drop trigger if exists matriculas_tocar_atualizado_em on public.matriculas;
create trigger matriculas_tocar_atualizado_em
before update on public.matriculas
for each row execute function public.tocar_atualizado_em();

create or replace function public.registrar_evento_matricula()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.matriculas_eventos (matricula_id, ator_id, acao, dados)
  values (
    new.id,
    auth.uid(),
    lower(tg_op),
    jsonb_build_object(
      'user_id', new.user_id,
      'plano_codigo', new.plano_codigo,
      'status', new.status,
      'inicio_em', new.inicio_em,
      'fim_em', new.fim_em,
      'origem', new.origem
    )
  );
  return new;
end;
$$;

drop trigger if exists matriculas_registrar_evento on public.matriculas;
create trigger matriculas_registrar_evento
after insert or update on public.matriculas
for each row execute function public.registrar_evento_matricula();

-- ---------------------------------------------------------------------------
-- 3. Funções de acesso usadas pelo app e pelas políticas
-- ---------------------------------------------------------------------------

create or replace function public.eh_equipe()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('professor', 'admin')
  );
$$;

create or replace function public.eh_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$$;

create or replace function public.pode_gerenciar_acesso()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.eh_equipe()
    or coalesce(auth.role(), '') = 'service_role'
    or (auth.uid() is null and coalesce(auth.role(), 'interno') <> 'anon');
$$;

create or replace function public.nivel_plano_atual()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(max(p.nivel), 0)::integer
  from public.matriculas m
  join public.planos p on p.codigo = m.plano_codigo
  where m.user_id = auth.uid()
    and m.status = 'ativa'
    and m.inicio_em <= now()
    and m.fim_em > now()
    and p.ativo = true;
$$;

create or replace function public.meu_acesso()
returns table (
  user_id uuid,
  role text,
  plano_codigo text,
  plano_nivel integer,
  matricula_status text,
  inicio_em timestamptz,
  fim_em timestamptz,
  recursos text[]
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with perfil as (
    select coalesce(p.role, 'aluno') as role
    from public.profiles p
    where p.id = auth.uid()
  ),
  melhor as (
    select
      m.plano_codigo,
      p.nivel,
      m.status,
      m.inicio_em,
      m.fim_em
    from public.matriculas m
    join public.planos p on p.codigo = m.plano_codigo
    where m.user_id = auth.uid()
      and m.status = 'ativa'
      and m.inicio_em <= now()
      and m.fim_em > now()
      and p.ativo = true
    order by p.nivel desc, m.fim_em desc
    limit 1
  ),
  dados as (
    select
      coalesce((select role from perfil), 'aluno') as role,
      (select plano_codigo from melhor) as plano_codigo,
      coalesce((select nivel from melhor), 0)::integer as plano_nivel,
      (select status from melhor) as matricula_status,
      (select inicio_em from melhor) as inicio_em,
      (select fim_em from melhor) as fim_em
  )
  select
    auth.uid(),
    d.role,
    d.plano_codigo,
    d.plano_nivel,
    d.matricula_status,
    d.inicio_em,
    d.fim_em,
    case
      when d.role in ('professor', 'admin') or d.plano_nivel >= 3 then
        array['banco', 'treino', 'historico_basico', 'simulado', 'relatorio', 'cronograma', 'aulas', 'ao_vivo', 'acompanhamento']
      when d.plano_nivel = 2 then
        array['banco', 'treino', 'historico_basico', 'simulado', 'relatorio', 'cronograma', 'aulas']
      when d.plano_nivel = 1 then
        array['banco', 'treino', 'historico_basico']
      else
        array[]::text[]
    end
  from dados d;
$$;

create or replace function public.tem_recurso(p_recurso text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.eh_equipe()
    or public.nivel_plano_atual() >= case lower(btrim(coalesce(p_recurso, '')))
      when 'banco' then 1
      when 'treino' then 1
      when 'historico_basico' then 1
      when 'simulado' then 2
      when 'relatorio' then 2
      when 'cronograma' then 2
      when 'aulas' then 2
      when 'ao_vivo' then 3
      when 'acompanhamento' then 3
      else 99
    end;
$$;

-- ---------------------------------------------------------------------------
-- 4. RPCs de operação: liberar, gerar código, resgatar e suspender
-- ---------------------------------------------------------------------------

create or replace function public.liberar_matricula_manual(
  p_user_id uuid,
  p_plano_codigo text,
  p_inicio_em timestamptz,
  p_fim_em timestamptz,
  p_observacoes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode liberar matrícula.';
  end if;

  if p_inicio_em is null or p_fim_em is null or p_fim_em <= p_inicio_em then
    raise exception 'Período de matrícula inválido.';
  end if;

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Aluno não encontrado em profiles.';
  end if;

  insert into public.matriculas (
    user_id, plano_codigo, status, inicio_em, fim_em, origem, observacoes, criado_por
  )
  values (
    p_user_id, lower(btrim(p_plano_codigo)), 'ativa', p_inicio_em, p_fim_em,
    'manual', p_observacoes, auth.uid()
  )
  returning id into v_id;

  -- Compatibilidade com o app atual, que ainda usa profiles.ativo como porteira.
  update public.profiles set ativo = true where id = p_user_id;

  return v_id;
end;
$$;

create or replace function public.gerar_codigo_ativacao(
  p_matricula_id uuid,
  p_expira_em timestamptz default (now() + interval '30 days')
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_codigo text;
  v_normalizado text;
  v_email_comprador text;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode gerar código de ativação.';
  end if;

  select email_comprador into v_email_comprador
  from public.matriculas
  where id = p_matricula_id;

  if not found then
    raise exception 'Matrícula não encontrada.';
  end if;

  update public.codigos_ativacao
  set revogado_em = now()
  where matricula_id = p_matricula_id
    and usado_em is null
    and revogado_em is null;

  v_normalizado := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  v_codigo := substr(v_normalizado, 1, 4) || '-' ||
              substr(v_normalizado, 5, 4) || '-' ||
              substr(v_normalizado, 9, 4) || '-' ||
              substr(v_normalizado, 13, 4);

  insert into public.codigos_ativacao (
    matricula_id, codigo_hash, email_comprador, expira_em, criado_por
  )
  values (
    p_matricula_id,
    encode(sha256(convert_to(v_normalizado, 'UTF8')), 'hex'),
    v_email_comprador,
    p_expira_em,
    auth.uid()
  );

  -- O código em texto puro só aparece neste retorno. Guarde/envie na hora.
  return v_codigo;
end;
$$;

create or replace function public.resgatar_codigo_ativacao(p_codigo text)
returns table (
  matricula_id uuid,
  plano_codigo text,
  inicio_em timestamptz,
  fim_em timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_normalizado text;
  v_hash text;
  v_codigo public.codigos_ativacao%rowtype;
  v_matricula public.matriculas%rowtype;
  v_inicio timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Faça login antes de resgatar o código.';
  end if;

  v_normalizado := regexp_replace(upper(coalesce(p_codigo, '')), '[^A-Z0-9]', '', 'g');
  if length(v_normalizado) <> 16 then
    raise exception 'Código de ativação inválido.';
  end if;

  v_hash := encode(sha256(convert_to(v_normalizado, 'UTF8')), 'hex');

  select c.* into v_codigo
  from public.codigos_ativacao c
  where c.codigo_hash = v_hash
  for update;

  if not found
     or v_codigo.usado_em is not null
     or v_codigo.revogado_em is not null
     or v_codigo.expira_em <= now() then
    raise exception 'Código de ativação inválido, usado ou expirado.';
  end if;

  select m.* into v_matricula
  from public.matriculas m
  where m.id = v_codigo.matricula_id
  for update;

  if v_matricula.status in ('cancelada', 'expirada', 'reembolsada', 'suspensa') then
    raise exception 'Esta matrícula não está disponível para ativação.';
  end if;

  if v_matricula.user_id is not null and v_matricula.user_id <> auth.uid() then
    raise exception 'Este código já pertence a outro aluno.';
  end if;

  if v_matricula.fim_em is null then
    raise exception 'Matrícula sem data final. Peça para a equipe corrigir antes de ativar.';
  end if;

  v_inicio := coalesce(v_matricula.inicio_em, now());
  if v_matricula.fim_em <= now() or v_matricula.fim_em <= v_inicio then
    raise exception 'Esta matrícula já venceu.';
  end if;

  update public.matriculas
  set user_id = auth.uid(),
      status = 'ativa',
      inicio_em = v_inicio
  where id = v_matricula.id
  returning * into v_matricula;

  update public.codigos_ativacao
  set usado_por = auth.uid(),
      usado_em = now()
  where id = v_codigo.id;

  update public.profiles set ativo = true where id = auth.uid();

  return query
  select v_matricula.id, v_matricula.plano_codigo, v_matricula.inicio_em, v_matricula.fim_em;
end;
$$;

create or replace function public.alterar_status_matricula(
  p_matricula_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_user_id uuid;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode alterar o status da matrícula.';
  end if;

  if v_status not in ('pendente', 'ativa', 'suspensa', 'cancelada', 'expirada', 'reembolsada') then
    raise exception 'Status de matrícula inválido: %', p_status;
  end if;

  update public.matriculas
  set status = v_status,
      cancelada_em = case
        when v_status in ('cancelada', 'reembolsada') then coalesce(cancelada_em, now())
        else cancelada_em
      end
  where id = p_matricula_id
  returning user_id into v_user_id;

  if not found then
    raise exception 'Matrícula não encontrada.';
  end if;

  if v_user_id is not null then
    update public.profiles p
    set ativo = (
      p.role in ('professor', 'admin')
      or exists (
        select 1
        from public.matriculas m
        where m.user_id = p.id
          and m.status = 'ativa'
          and m.fim_em > now()
      )
    )
    where p.id = v_user_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. RLS e grants das tabelas novas
-- ---------------------------------------------------------------------------

-- A equipe precisa listar alunos para liberar acesso. As políticas antigas de
-- profiles (ver/atualizar o próprio perfil) são mantidas.
alter table public.profiles enable row level security;

drop policy if exists profiles_select_equipe on public.profiles;
create policy profiles_select_equipe
on public.profiles for select to authenticated
using (public.eh_equipe());

revoke all on public.profiles from anon;
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

alter table public.planos enable row level security;
alter table public.matriculas enable row level security;
alter table public.codigos_ativacao enable row level security;
alter table public.matriculas_eventos enable row level security;

drop policy if exists planos_select_autenticado on public.planos;
create policy planos_select_autenticado
on public.planos for select to authenticated
using (ativo = true or public.eh_equipe());

drop policy if exists planos_insert_equipe on public.planos;
create policy planos_insert_equipe
on public.planos for insert to authenticated
with check (public.eh_equipe());

drop policy if exists planos_update_equipe on public.planos;
create policy planos_update_equipe
on public.planos for update to authenticated
using (public.eh_equipe())
with check (public.eh_equipe());

drop policy if exists planos_delete_admin on public.planos;
create policy planos_delete_admin
on public.planos for delete to authenticated
using (public.eh_admin());

drop policy if exists matriculas_select_propria_ou_equipe on public.matriculas;
create policy matriculas_select_propria_ou_equipe
on public.matriculas for select to authenticated
using (user_id = auth.uid() or public.eh_equipe());

drop policy if exists matriculas_insert_equipe on public.matriculas;
create policy matriculas_insert_equipe
on public.matriculas for insert to authenticated
with check (public.eh_equipe());

drop policy if exists matriculas_update_equipe on public.matriculas;
create policy matriculas_update_equipe
on public.matriculas for update to authenticated
using (public.eh_equipe())
with check (public.eh_equipe());

drop policy if exists matriculas_delete_admin on public.matriculas;
create policy matriculas_delete_admin
on public.matriculas for delete to authenticated
using (public.eh_admin());

drop policy if exists codigos_select_equipe on public.codigos_ativacao;
create policy codigos_select_equipe
on public.codigos_ativacao for select to authenticated
using (public.eh_equipe());

drop policy if exists codigos_insert_equipe on public.codigos_ativacao;
create policy codigos_insert_equipe
on public.codigos_ativacao for insert to authenticated
with check (public.eh_equipe());

drop policy if exists codigos_update_equipe on public.codigos_ativacao;
create policy codigos_update_equipe
on public.codigos_ativacao for update to authenticated
using (public.eh_equipe())
with check (public.eh_equipe());

drop policy if exists codigos_delete_admin on public.codigos_ativacao;
create policy codigos_delete_admin
on public.codigos_ativacao for delete to authenticated
using (public.eh_admin());

drop policy if exists matriculas_eventos_select_equipe on public.matriculas_eventos;
create policy matriculas_eventos_select_equipe
on public.matriculas_eventos for select to authenticated
using (public.eh_equipe());

revoke all on public.planos from anon, authenticated;
revoke all on public.matriculas from anon, authenticated;
revoke all on public.codigos_ativacao from anon, authenticated;
revoke all on public.matriculas_eventos from anon, authenticated;

grant select, insert, update, delete on public.planos to authenticated;
grant select, insert, update, delete on public.matriculas to authenticated;
grant select, insert, update, delete on public.codigos_ativacao to authenticated;
grant select on public.matriculas_eventos to authenticated;

grant all on public.planos to service_role;
grant all on public.matriculas to service_role;
grant all on public.codigos_ativacao to service_role;
grant all on public.matriculas_eventos to service_role;

revoke all on function public.eh_equipe() from public;
revoke all on function public.eh_admin() from public;
revoke all on function public.pode_gerenciar_acesso() from public;
revoke all on function public.nivel_plano_atual() from public;
revoke all on function public.meu_acesso() from public;
revoke all on function public.tem_recurso(text) from public;
revoke all on function public.liberar_matricula_manual(uuid, text, timestamptz, timestamptz, text) from public;
revoke all on function public.gerar_codigo_ativacao(uuid, timestamptz) from public;
revoke all on function public.resgatar_codigo_ativacao(text) from public;
revoke all on function public.alterar_status_matricula(uuid, text) from public;

grant execute on function public.eh_equipe() to authenticated, service_role;
grant execute on function public.eh_admin() to authenticated, service_role;
grant execute on function public.pode_gerenciar_acesso() to authenticated, service_role;
grant execute on function public.nivel_plano_atual() to authenticated, service_role;
grant execute on function public.meu_acesso() to authenticated, service_role;
grant execute on function public.tem_recurso(text) to authenticated, service_role;
grant execute on function public.liberar_matricula_manual(uuid, text, timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.gerar_codigo_ativacao(uuid, timestamptz) to authenticated, service_role;
grant execute on function public.resgatar_codigo_ativacao(text) to authenticated, service_role;
grant execute on function public.alterar_status_matricula(uuid, text) to authenticated, service_role;

commit;

-- ---------------------------------------------------------------------------
-- Pós-migration manual (SÓ depois que este arquivo inteiro terminar sem erro;
-- se role não existir, a migration não foi aplicada ou sofreu rollback)
-- ---------------------------------------------------------------------------
-- 0. Diagnóstico rápido:
-- select
--   exists (
--     select 1 from information_schema.columns
--     where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'
--   ) as tem_role,
--   to_regclass('public.planos') as planos,
--   to_regclass('public.matriculas') as matriculas,
--   to_regprocedure('public.meu_acesso()') as meu_acesso;
--
-- 1. Promova sua conta principal a admin, trocando o e-mail:
-- update public.profiles set role = 'admin' where email = 'SEU_EMAIL_AQUI'
-- returning id, nome, email, role, is_professor, ativo;
--
-- 2. Confira os planos:
-- select * from public.planos order by nivel;
--
-- 3. Libere um aluno de teste pelo SQL Editor:
-- select public.liberar_matricula_manual(
--   'UUID_DO_ALUNO', 'autonomo', now(), now() + interval '84 days', 'teste'
-- );
--
-- 4. Logada como aluno no app, confira:
-- select * from public.meu_acesso();
-- select public.tem_recurso('simulado');
--
-- Rollback destrutivo (apaga matrículas/códigos criados; só com backup):
-- drop table if exists public.matriculas_eventos;
-- drop table if exists public.codigos_ativacao;
-- drop table if exists public.matriculas;
-- drop table if exists public.planos;
