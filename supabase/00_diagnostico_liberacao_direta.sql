-- Questões IF — diagnóstico SOMENTE LEITURA da liberação direta
-- ONDE RODAR: Supabase > SQL Editor > New query, fonte Database.
-- Não cria, altera, apaga, importa nem libera nada. Termina com rollback.
-- Devolver o resultado inteiro. Não enviar senha, service_role key ou JWT.

begin transaction read only;
set local statement_timeout = '30s';

select jsonb_pretty(jsonb_build_object(
  'agora_banco', now(),
  'funcoes', (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.proname, x.argumentos), '[]'::jsonb)
    from (
      select proc.proname,
             pg_get_function_identity_arguments(proc.oid) as argumentos,
             pg_get_function_result(proc.oid) as retorno,
             proc.prosecdef as security_definer
      from pg_proc as proc
      join pg_namespace as ns on ns.oid = proc.pronamespace
      where ns.nspname = 'public'
        and proc.proname in (
          'liberar_matricula_manual', 'excluir_matricula_teste',
          'alterar_status_matricula', 'meu_acesso', 'pode_gerenciar_acesso'
        )
    ) x
  ),
  'matriculas_recentes', (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.criado_em desc), '[]'::jsonb)
    from (
      select m.id, m.user_id, p.nome, p.email, p.role, p.ativo as profile_ativo,
             m.plano_codigo, m.status, m.inicio_em, m.fim_em,
             m.inicio_em > now() as inicio_no_futuro,
             extract(epoch from (m.inicio_em - now()))::bigint as segundos_ate_inicio,
             m.origem, m.email_comprador, m.criado_em
      from public.matriculas m
      left join public.profiles p on p.id = m.user_id
      order by m.criado_em desc
      limit 30
    ) x
  ),
  'perfis_duplicados_por_email_ou_nome', (
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
    from (
      select lower(coalesce(email, '')) as email,
             lower(coalesce(nome, '')) as nome,
             count(*) as perfis
      from public.profiles
      group by lower(coalesce(email, '')), lower(coalesce(nome, ''))
      having count(*) > 1
    ) x
  ),
  'planos', (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.nivel), '[]'::jsonb)
    from (select codigo, nome, nivel, ativo from public.planos) x
  )
)) as diagnostico_liberacao_direta;

rollback;
