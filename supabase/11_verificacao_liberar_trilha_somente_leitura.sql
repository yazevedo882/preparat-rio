-- Questões IF — verificação pós-migration 11 (somente leitura)
-- ONDE RODAR: Supabase > SQL Editor > New query, fonte Database,
-- depois de aplicar a migration 11. Não altera nada.
-- Esperado: ok=true, colunas campus_alvo/situacao_prova presentes,
-- RPC liberar_trilha_completa presente, anon sem executar,
-- helper interna sem authenticated, contagens sem duplicidade nova.

with funcoes as (
  select
    p.proname,
    pg_get_function_identity_arguments(p.oid) as argumentos,
    has_function_privilege('anon', p.oid, 'execute') as anon_executa,
    has_function_privilege('authenticated', p.oid, 'execute') as authenticated_executa
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('liberar_trilha_completa', 'instituto_sem_prova_conhecido')
),
colunas as (
  select column_name
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'profiles'
    and column_name in ('campus_alvo', 'situacao_prova')
),
duplicadas as (
  select count(*) as grupos
  from (
    select user_id, plano_codigo
    from public.matriculas
    where status = 'ativa' and inicio_em <= now() and fim_em > now()
    group by user_id, plano_codigo
    having count(*) > 1
  ) d
),
liberacoes_duplicadas as (
  select count(*) as grupos
  from (
    select simulado_id, user_id
    from public.liberacoes_simulado
    where escopo = 'aluno'
    group by simulado_id, user_id
    having count(*) > 1
  ) d
)
select jsonb_build_object(
  'ok',
    (select count(*) from colunas) = 2
    and exists (select 1 from funcoes where proname = 'liberar_trilha_completa'
                and anon_executa = false and authenticated_executa = true)
    and exists (select 1 from funcoes where proname = 'instituto_sem_prova_conhecido'
                and anon_executa = false and authenticated_executa = false),
  'colunas_profiles', (select coalesce(jsonb_agg(column_name order by column_name), '[]'::jsonb) from colunas),
  'funcoes', (select coalesce(jsonb_agg(to_jsonb(f) order by proname), '[]'::jsonb) from funcoes f),
  'matriculas_ativas_duplicadas_mesmo_plano', (select grupos from duplicadas),
  'liberacoes_aluno_duplicadas', (select grupos from liberacoes_duplicadas),
  'alunos_com_instituto_alvo', (
    select count(*) from public.profiles
    where coalesce(role, 'aluno') = 'aluno'
      and nullif(btrim(coalesce(instituto_alvo, '')), '') is not null
  ),
  'alunos_sem_instituto_alvo', (
    select count(*) from public.profiles
    where coalesce(role, 'aluno') = 'aluno'
      and nullif(btrim(coalesce(instituto_alvo, '')), '') is null
  )
) as verificacao_11;
