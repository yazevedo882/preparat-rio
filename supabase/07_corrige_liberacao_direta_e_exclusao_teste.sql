-- Questões IF — corrige liberação direta e exclusão de matrícula de teste
-- ONDE RODAR: Supabase do projeto Questões IF > SQL Editor > New query,
-- fonte Database, somente depois de backup e aprovação da Yasmim.
-- ORDEM: diagnóstico somente-leitura -> backup -> esta migration 07 ->
-- verificação no fim deste arquivo -> reteste sem plano/Treino/Autônomo/professora.
-- Não aplicar junto com importação das 846 questões sem testar acesso antes.
--
-- Problema corrigido:
--   1. Liberar direto dependia do relógio do aparelho da professora. Se
--      inicio_em ficasse no futuro, meu_acesso() não enxergava a matrícula.
--      Agora o banco clamp inicio_em para no máximo now() e preserva a duração.
--   2. Liberar de novo o mesmo aluno/plano criava matrículas repetidas.
--      Agora reaproveita/estende a matrícula ativa vigente do mesmo aluno/plano.
--   3. Limpeza de testes: excluir_matricula_teste apaga só matrícula e
--      códigos/eventos ligados a ela. Não apaga auth.users, profiles nem
--      respostas_aluno.

begin;

-- Preflight: para com mensagem clara se o schema real divergir do diagnóstico.
do $$
begin
  if to_regclass('public.matriculas') is null
     or to_regclass('public.profiles') is null
     or to_regclass('public.planos') is null
     or to_regclass('public.codigos_ativacao') is null then
    raise exception 'Preflight 07: tabela esperada ausente (matriculas/profiles/planos/codigos_ativacao). Rode o diagnóstico antes.';
  end if;

  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = 'pode_gerenciar_acesso'
  ) then
    raise exception 'Preflight 07: pode_gerenciar_acesso() ausente. A migration 01 precisa estar aplicada.';
  end if;
end;
$$;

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
  v_plano text := lower(btrim(coalesce(p_plano_codigo, '')));
  v_inicio timestamptz;
  v_fim timestamptz;
  v_duracao interval;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode liberar matrícula.';
  end if;

  if p_user_id is null or not exists (
    select 1 from public.profiles
    where id = p_user_id
      and coalesce(role, 'aluno') = 'aluno'
      and coalesce(is_professor, false) = false
  ) then
    raise exception 'Aluno não encontrado em profiles.';
  end if;

  if not exists (
    select 1 from public.planos
    where codigo = v_plano and ativo = true
  ) then
    raise exception 'Plano inválido ou inativo: %', p_plano_codigo;
  end if;

  if p_inicio_em is null or p_fim_em is null or p_fim_em <= p_inicio_em then
    raise exception 'Período de matrícula inválido.';
  end if;

  v_duracao := p_fim_em - p_inicio_em;
  -- O relógio do banco manda. Liberação direta vale agora, sem código.
  v_inicio := least(p_inicio_em, now());
  v_fim := greatest(p_fim_em, v_inicio + v_duracao);
  if v_fim <= now() then
    v_inicio := now();
    v_fim := now() + v_duracao;
  end if;

  -- Idempotência operacional: mesmo aluno + mesmo plano já ativo e vigente
  -- não cria outra matrícula igual; só estende o fim se o novo período for maior.
  select m.id
    into v_id
  from public.matriculas m
  where m.user_id = p_user_id
    and m.plano_codigo = v_plano
    and m.status = 'ativa'
    and m.inicio_em <= now()
    and m.fim_em > now()
  order by m.fim_em desc, m.criado_em desc
  limit 1
  for update;

  if v_id is not null then
    update public.matriculas
    set inicio_em = least(inicio_em, v_inicio),
        fim_em = greatest(fim_em, v_fim),
        observacoes = coalesce(p_observacoes, observacoes),
        atualizado_em = now()
    where id = v_id;
  else
    insert into public.matriculas (
      user_id, plano_codigo, status, inicio_em, fim_em, origem, observacoes, criado_por
    )
    values (
      p_user_id, v_plano, 'ativa', v_inicio, v_fim,
      'manual', p_observacoes, auth.uid()
    )
    returning id into v_id;
  end if;

  update public.profiles set ativo = true where id = p_user_id;
  return v_id;
end;
$$;

create or replace function public.excluir_matricula_teste(p_matricula_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode excluir matrícula de teste.';
  end if;

  select user_id into v_user_id
  from public.matriculas
  where id = p_matricula_id
  for update;

  if not found then
    raise exception 'Matrícula não encontrada.';
  end if;

  -- Códigos e eventos têm FK para matrícula; apagar explicitamente deixa
  -- a intenção clara mesmo se algum FK antigo não tiver cascade.
  delete from public.codigos_ativacao where matricula_id = p_matricula_id;

  if to_regclass('public.matriculas_eventos') is not null then
    delete from public.matriculas_eventos where matricula_id = p_matricula_id;
  end if;

  delete from public.matriculas where id = p_matricula_id;

  if v_user_id is not null then
    update public.profiles p
    set ativo = (
      p.role in ('professor', 'admin')
      or exists (
        select 1
        from public.matriculas m
        where m.user_id = p.id
          and m.status = 'ativa'
          and m.inicio_em <= now()
          and m.fim_em > now()
      )
    )
    where p.id = v_user_id;
  end if;

  return p_matricula_id;
end;
$$;

revoke all on function public.liberar_matricula_manual(uuid, text, timestamptz, timestamptz, text) from public;
revoke all on function public.excluir_matricula_teste(uuid) from public;
grant execute on function public.liberar_matricula_manual(uuid, text, timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.excluir_matricula_teste(uuid) to authenticated, service_role;

commit;

-- Verificação somente-leitura depois de aplicar:
-- select proname, pg_get_function_identity_arguments(oid) as argumentos
-- from pg_proc
-- where pronamespace = 'public'::regnamespace
--   and proname in ('liberar_matricula_manual', 'excluir_matricula_teste', 'meu_acesso')
-- order by proname;
