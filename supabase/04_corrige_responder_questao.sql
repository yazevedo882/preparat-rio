-- Questões IF: corrige o registro de resposta do treino.
-- Rodar depois da migration 03. Recria responder_questao_treino sem
-- ambiguidade entre colunas e parâmetros de saída, normaliza o gabarito
-- (aceita "D", "d", "D)" etc.) e garante que colunas antigas de
-- respostas_aluno não bloqueiem o insert da RPC.

begin;

alter table public.respostas_aluno
  add column if not exists criado_em timestamptz not null default now();
alter table public.respostas_aluno
  add column if not exists atualizado_em timestamptz not null default now();

-- Se a tabela já existia com colunas extras obrigatórias sem padrão,
-- elas fariam a RPC falhar. Solta o NOT NULL só dessas colunas extras.
do $$
declare
  c record;
begin
  for c in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'respostas_aluno'
      and is_nullable = 'NO'
      and column_default is null
      and is_identity = 'NO'
      and column_name not in ('user_id', 'questao_id', 'resposta', 'acertou', 'criado_em', 'atualizado_em')
  loop
    execute format('alter table public.respostas_aluno alter column %I drop not null', c.column_name);
  end loop;
end
$$;

create unique index if not exists respostas_aluno_user_questao_uidx
  on public.respostas_aluno (user_id, questao_id);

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
#variable_conflict use_column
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
    upper(substring(btrim(q.correta) from '^[A-Ea-e]')),
    coalesce(nullif(btrim(q.explicacao), ''), nullif(btrim(q.explicacao_gerada), ''))
  into v_correta, v_explicacao
  from public.questoes q
  where q.id = p_questao_id
    and q.anulada is false;

  if not found then
    raise exception 'Questão não encontrada.';
  end if;

  v_acertou := v_resposta = v_correta;

  insert into public.respostas_aluno as r (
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

revoke all on function public.responder_questao_treino(bigint, text) from public, anon;
grant execute on function public.responder_questao_treino(bigint, text) to authenticated, service_role;

commit;
