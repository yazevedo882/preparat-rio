-- Migration 10: formatos com 4 ou 5 alternativas (IFRN A-D).
-- NÃO aplicada automaticamente. Ordem: backup -> esta migration -> verificação
-- somente-leitura -> preview -> aprovação da Yasmim -> merge/importação IFRN.
begin;
do $$ begin
  if exists (select 1 from public.questoes q where jsonb_typeof(q.opcoes) <> 'array'
    or jsonb_array_length(q.opcoes) not in (4,5)
    or (not q.anulada and position(upper(substring(btrim(q.correta) from '^[A-Ea-e]')) in 'ABCDE') > jsonb_array_length(q.opcoes))) then
    raise exception 'Preflight: questão com opções/gabarito incompatíveis.';
  end if;
end $$;
alter table public.questoes drop constraint if exists questoes_opcoes_correta_check;
alter table public.questoes add constraint questoes_opcoes_correta_check check (
  jsonb_typeof(opcoes) = 'array' and jsonb_array_length(opcoes) in (4,5)
  and (anulada or position(upper(substring(btrim(correta) from '^[A-Ea-e]')) in 'ABCDE') between 1 and jsonb_array_length(opcoes))
);
create or replace function public.responder_questao_treino(
  p_questao_id bigint,
  p_resposta text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_resposta text := upper(btrim(coalesce(p_resposta, '')));
  v_correta text;
  v_explicacao text;
  v_qtd_opcoes integer;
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
    coalesce(nullif(btrim(q.explicacao), ''), nullif(btrim(q.explicacao_gerada), '')),
    jsonb_array_length(coalesce(q.opcoes, '[]'::jsonb))
  into v_correta, v_explicacao, v_qtd_opcoes
  from public.questoes q
  where q.id = p_questao_id
    and q.anulada is false;

  if not found then
    raise exception 'Questão não encontrada.';
  end if;

  if v_qtd_opcoes not in (4,5) or position(v_resposta in 'ABCDE') > v_qtd_opcoes then
    raise exception 'Resposta fora das alternativas desta questão.';
  end if;
  v_acertou := v_resposta = v_correta;

  update public.respostas_aluno r
  set resposta = v_resposta,
      acertou = v_acertou,
      atualizado_em = now()
  where r.user_id = v_user_id
    and r.questao_id = p_questao_id;

  if not found then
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
    );
  end if;

  return jsonb_build_object(
    'questao_id', p_questao_id,
    'resposta', v_resposta,
    'acertou', v_acertou,
    'correta', v_correta,
    'explicacao', v_explicacao
  );
end;
$$;
create or replace function public.responder_tentativa(
  p_tentativa_id uuid,
  p_questao_id bigint,
  p_resposta text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_resposta text := upper(btrim(coalesce(p_resposta, '')));
  v_correta text;
  v_anulada boolean;
  v_pontua boolean;
  v_qtd_opcoes integer;
begin
  if v_resposta not in ('A', 'B', 'C', 'D', 'E') then
    raise exception 'Resposta inválida.';
  end if;

  if not exists (
    select 1
    from public.tentativas t
    join public.simulado_questoes sq
      on sq.simulado_id = t.simulado_id and sq.questao_id = p_questao_id
    where t.id = p_tentativa_id
      and t.user_id = auth.uid()
      and t.status = 'aberta'
  ) then
    raise exception 'Tentativa aberta não encontrada ou questão fora deste simulado.';
  end if;

  select upper(substring(btrim(q.correta) from '^[A-Ea-e]')),
         q.anulada,
         sq.pontua and not q.anulada,
         jsonb_array_length(coalesce(q.opcoes, '[]'::jsonb))
    into v_correta, v_anulada, v_pontua, v_qtd_opcoes
  from public.tentativas t
  join public.simulado_questoes sq
    on sq.simulado_id = t.simulado_id and sq.questao_id = p_questao_id
  join public.questoes q on q.id = sq.questao_id
  where t.id = p_tentativa_id;

  if not found then
    raise exception 'Questão não encontrada neste simulado.';
  end if;
  if v_qtd_opcoes not in (4,5) or position(v_resposta in 'ABCDE') > v_qtd_opcoes then
    raise exception 'Resposta fora das alternativas desta questão.';
  end if;
  if v_pontua and v_correta is null then
    raise exception 'Questão pontuável sem gabarito válido.';
  end if;

  insert into public.tentativa_respostas (tentativa_id, questao_id, resposta, acertou)
  values (
    p_tentativa_id,
    p_questao_id,
    v_resposta,
    case when v_pontua then v_resposta = v_correta else null end
  )
  on conflict (tentativa_id, questao_id) do update
  set resposta = excluded.resposta,
      acertou = excluded.acertou,
      respondida_em = now();

  return jsonb_build_object(
    'registrado', true,
    'questao_id', p_questao_id,
    'anulada', v_anulada,
    'pontua', v_pontua
  );
end
$$;
revoke all on function public.responder_questao_treino(bigint,text) from public, anon;
grant execute on function public.responder_questao_treino(bigint,text) to authenticated, service_role;
revoke all on function public.responder_tentativa(uuid,bigint,text) from public, anon;
grant execute on function public.responder_tentativa(uuid,bigint,text) to authenticated, service_role;
commit;
