-- 03_rpc_questoes_respostas.sql
-- Questões IF: listagem paginada sem gabarito + resposta gravada no servidor.
-- Baseado nas colunas reais de public.questoes confirmadas em 24/12/2026:
-- disciplina/opcoes (não materia/alternativa_*), anulada, explicacao_gerada.
--
-- Ordem de uso: aplicar junto com o patch do app que troca
-- questoes.select('*') e o insert direto em respostas_aluno pelas RPCs.
-- Se o app antigo continuar inserindo direto, ele perde permissão de escrita
-- em respostas_aluno — de propósito, para o cliente não declarar o próprio acerto.

begin;

do $$
begin
  if to_regprocedure('public.tem_recurso(text)') is null then
    raise exception 'Rode 01_acesso_por_plano.sql antes desta migration.';
  end if;

  if to_regclass('public.questoes') is null then
    raise exception 'Tabela public.questoes não encontrada.';
  end if;

  -- Se respostas_aluno já existir com outro desenho, parar antes de mexer.
  if to_regclass('public.respostas_aluno') is not null then
    if exists (
      select 1
      from (values ('user_id'), ('questao_id'), ('resposta'), ('acertou')) as obrigatoria(coluna)
      where not exists (
        select 1
        from information_schema.columns c
        where c.table_schema = 'public'
          and c.table_name = 'respostas_aluno'
          and c.column_name = obrigatoria.coluna
      )
    ) then
      raise exception 'respostas_aluno existe com colunas diferentes do esperado; revisar antes de aplicar.';
    end if;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 1. Histórico de respostas do treino
-- ---------------------------------------------------------------------------
create table if not exists public.respostas_aluno (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  questao_id bigint not null references public.questoes(id) on delete cascade,
  resposta text not null check (resposta in ('A', 'B', 'C', 'D', 'E')),
  acertou boolean not null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, questao_id)
);

-- Se a tabela já existia sem unicidade, criar índice único para o upsert.
-- Se houver duplicatas antigas, esta linha falha e a transação volta inteira:
-- limpar duplicatas mantendo a resposta mais recente antes de rerodar.
create unique index if not exists respostas_aluno_user_questao_uidx
  on public.respostas_aluno (user_id, questao_id);

alter table public.respostas_aluno
  add column if not exists criado_em timestamptz not null default now();
alter table public.respostas_aluno
  add column if not exists atualizado_em timestamptz not null default now();

alter table public.respostas_aluno enable row level security;

-- Remover policies antigas desconhecidas: escrita direta do cliente fecha aqui.
do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'respostas_aluno'
  loop
    execute format('drop policy if exists %I on public.respostas_aluno', p.policyname);
  end loop;
end
$$;

create policy respostas_aluno_select_propria_ou_equipe
on public.respostas_aluno
for select
to authenticated
using (user_id = auth.uid() or public.eh_equipe());

revoke all on table public.respostas_aluno from public, anon, authenticated;
grant select on table public.respostas_aluno to authenticated;
grant all on table public.respostas_aluno to service_role;

-- ---------------------------------------------------------------------------
-- 2. Listagem paginada sem gabarito
-- ---------------------------------------------------------------------------
drop function if exists public.listar_questoes_sem_gabarito(text, text, text, integer, integer);
drop function if exists public.listar_questoes_sem_gabarito(text, text, text, integer, integer, integer);

create function public.listar_questoes_sem_gabarito(
  p_instituto text default null,
  p_disciplina text default null,
  p_assunto text default null,
  p_ano integer default null,
  p_limite integer default 50,
  p_offset integer default 0
)
returns table (
  id bigint,
  instituto text,
  ano integer,
  disciplina text,
  assunto text,
  enunciado text,
  opcoes jsonb,
  imagem_url text,
  imagens_urls text[],
  padrao text,
  dificuldade text,
  prova_id bigint,
  numero_na_prova integer,
  assunto_original text,
  habilidade text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    q.id,
    q.instituto,
    q.ano,
    q.disciplina,
    q.assunto,
    q.enunciado,
    q.opcoes,
    q.imagem_url,
    q.imagens_urls::text[],
    q.padrao,
    q.dificuldade,
    q.prova_id,
    q.numero_na_prova,
    q.assunto_original,
    q.habilidade
  from public.questoes q
  where public.tem_recurso('banco')
    and q.anulada is false
    and (p_instituto is null or q.instituto = p_instituto)
    and (p_disciplina is null or q.disciplina = p_disciplina)
    and (p_assunto is null or q.assunto = p_assunto)
    and (p_ano is null or q.ano = p_ano)
  order by q.ano desc, q.prova_id nulls last, q.numero_na_prova nulls last, q.id
  limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- ---------------------------------------------------------------------------
-- 3. Responder no servidor e gravar histórico
-- ---------------------------------------------------------------------------
drop function if exists public.responder_questao_treino(bigint, text);

create function public.responder_questao_treino(
  p_questao_id bigint,
  p_resposta text
)
returns table (
  questao_id bigint,
  resposta text,
  acertou boolean,
  correta text,
  explicacao text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_resposta text := upper(btrim(coalesce(p_resposta, '')));
  v_correta text;
  v_explicacao text;
  v_acertou boolean;
begin
  if v_user_id is null then
    raise exception 'Faça login para responder.';
  end if;

  if not public.tem_recurso('treino') then
    raise exception 'Seu plano não inclui treino de questões.';
  end if;

  if v_resposta not in ('A', 'B', 'C', 'D', 'E') then
    raise exception 'Resposta inválida.';
  end if;

  select
    upper(btrim(q.correta)),
    coalesce(nullif(btrim(q.explicacao), ''), q.explicacao_gerada)
  into v_correta, v_explicacao
  from public.questoes q
  where q.id = p_questao_id
    and q.anulada is false;

  if not found then
    raise exception 'Questão não encontrada.';
  end if;

  v_acertou := v_resposta = v_correta;

  insert into public.respostas_aluno (
    user_id,
    questao_id,
    resposta,
    acertou,
    atualizado_em
  )
  values (
    v_user_id,
    p_questao_id,
    v_resposta,
    v_acertou,
    now()
  )
  on conflict (user_id, questao_id) do update
  set resposta = excluded.resposta,
      acertou = excluded.acertou,
      atualizado_em = now();

  return query
  select p_questao_id, v_resposta, v_acertou, v_correta, v_explicacao;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Dono do job de extração/análise
-- ---------------------------------------------------------------------------
-- A API passa a gravar user_id em extracoes e /api/extrair-status só devolve
-- o resultado para o dono ou para a equipe.
do $$
begin
  if to_regclass('public.extracoes') is not null then
    alter table public.extracoes
      add column if not exists user_id uuid references public.profiles(id) on delete set null;
    create index if not exists extracoes_user_id_idx on public.extracoes (user_id);
  end if;
end
$$;

revoke all on function public.listar_questoes_sem_gabarito(text, text, text, integer, integer, integer) from public, anon;
revoke all on function public.responder_questao_treino(bigint, text) from public, anon;
grant execute on function public.listar_questoes_sem_gabarito(text, text, text, integer, integer, integer) to authenticated, service_role;
grant execute on function public.responder_questao_treino(bigint, text) to authenticated, service_role;

commit;

-- Conferência rápida depois de aplicar:
-- select policyname, cmd, permissive, roles, qual, with_check
-- from pg_policies
-- where schemaname = 'public' and tablename = 'respostas_aluno';
--
-- Etapa final, só depois que o app parar de consultar public.questoes direto:
-- revoke select on public.questoes from authenticated;
-- drop policy if exists questoes_select_plano_ou_equipe on public.questoes;
-- Aí o aluno só recebe questão pelas RPCs/API, sem gabarito vazando na consulta.
