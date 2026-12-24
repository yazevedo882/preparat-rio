-- Questões IF: correção definitiva do registro de resposta.
-- A migration 04 ainda falhava com:
--   column reference "questao_id" is ambiguous
-- porque a função retornava TABLE(questao_id, resposta, acertou, ...)
-- e esses nomes de saída colidiam com as colunas de respostas_aluno
-- no INSERT ... ON CONFLICT.
--
-- Aqui a função passa a retornar jsonb (sem variáveis de saída com nome
-- de coluna) e grava com UPDATE + INSERT, sem ON CONFLICT.
-- Também cria a RPC de gabarito só para equipe, para o PDF da professora
-- continuar saindo com gabarito sem expor resposta ao aluno na listagem.

begin;

drop function if exists public.responder_questao_treino(bigint, text);

create function public.responder_questao_treino(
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

revoke all on function public.responder_questao_treino(bigint, text) from public, anon;
grant execute on function public.responder_questao_treino(bigint, text) to authenticated, service_role;

-- Gabarito só para equipe (PDF da professora). Aluno não recebe nada.
create or replace function public.gabarito_questoes_equipe(p_ids bigint[])
returns table (
  id bigint,
  correta text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    q.id,
    upper(substring(btrim(q.correta) from '^[A-Ea-e]'))
  from public.questoes q
  where public.eh_equipe()
    and q.id = any(coalesce(p_ids, array[]::bigint[]));
$$;

revoke all on function public.gabarito_questoes_equipe(bigint[]) from public, anon;
grant execute on function public.gabarito_questoes_equipe(bigint[]) to authenticated, service_role;

commit;
