-- Questões IF — verificação pós-07b dos grants das RPCs (somente leitura)
-- ONDE RODAR: Supabase > SQL Editor > New query, fonte Database, depois da
-- migration 07b_endurece_grants_rpc.sql. Cola o arquivo inteiro e clica Run.
-- Devolve UMA célula JSON, sem e-mail nem dado pessoal.
-- Esperado: ok=true; anon_pode_executar=false em toda função presente;
-- authenticated=true só nas RPCs do app/RLS; helper interna e triggers com
-- authenticated=false. Funções de upgrade ausentes são normais antes da 08.

begin transaction read only;
set local statement_timeout = '30s';
set local lock_timeout = '5s';

with esperadas(assinatura, categoria, obrigatoria_antes_08) as (
  values
    ('public.eh_equipe()', 'authenticated', true),
    ('public.eh_admin()', 'authenticated', true),
    ('public.pode_gerenciar_acesso()', 'authenticated', true),
    ('public.nivel_plano_atual()', 'authenticated', true),
    ('public.meu_acesso()', 'authenticated', true),
    ('public.tem_recurso(text)', 'authenticated', true),
    ('public.liberar_matricula_manual(uuid,text,timestamp with time zone,timestamp with time zone,text)', 'authenticated', true),
    ('public.gerar_codigo_ativacao(uuid,timestamp with time zone)', 'authenticated', true),
    ('public.resgatar_codigo_ativacao(text)', 'authenticated', true),
    ('public.alterar_status_matricula(uuid,text)', 'authenticated', true),
    ('public.listar_questoes_sem_gabarito(text,text,text,integer,integer)', 'authenticated', false),
    ('public.listar_questoes_sem_gabarito(text,text,text,integer,integer,integer)', 'authenticated', true),
    ('public.responder_questao_treino(bigint,text)', 'authenticated', true),
    ('public.gabarito_questoes_equipe(bigint[])', 'authenticated', true),
    ('public.pode_ver_simulado(uuid)', 'authenticated', true),
    ('public.meus_simulados_liberados()', 'authenticated', true),
    ('public.questoes_do_simulado(uuid)', 'authenticated', true),
    ('public.iniciar_tentativa(uuid,text,uuid)', 'authenticated', true),
    ('public.responder_tentativa(uuid,bigint,text)', 'authenticated', true),
    ('public.entregar_tentativa(uuid)', 'authenticated', true),
    ('public.liberar_simulado_equipe(uuid,text,text,uuid,uuid,timestamp with time zone)', 'authenticated', true),
    ('public.excluir_matricula_teste(uuid)', 'authenticated', true),
    ('public.solicitar_upgrade(text,text,text)', 'authenticated', false),
    ('public.meus_pedidos_upgrade()', 'authenticated', false),
    ('public.cancelar_meu_upgrade(uuid)', 'authenticated', false),
    ('public.pedidos_upgrade_equipe()', 'authenticated', false),
    ('public.decidir_upgrade(uuid,text,text,text,text)', 'authenticated', false),
    ('public.matricula_vigente_upgrade(uuid)', 'interna', false),
    ('public.proteger_campos_privilegiados_profile()', 'interna', true),
    ('public.registrar_evento_matricula()', 'interna', true),
    ('public.tocar_atualizado_em()', 'interna', true)
),
avaliadas as (
  select
    e.assinatura,
    e.categoria,
    e.obrigatoria_antes_08,
    to_regprocedure(e.assinatura) as oid_funcao
  from esperadas e
),
detalhes as (
  select
    a.assinatura,
    a.categoria,
    a.obrigatoria_antes_08,
    a.oid_funcao is not null as presente,
    case when a.oid_funcao is null then null
         else (select p.prosecdef from pg_proc p where p.oid = a.oid_funcao)
    end as security_definer,
    case when a.oid_funcao is null then null
         else has_function_privilege('anon', a.oid_funcao, 'EXECUTE')
    end as anon_pode_executar,
    case when a.oid_funcao is null then null
         else has_function_privilege('authenticated', a.oid_funcao, 'EXECUTE')
    end as authenticated_pode_executar,
    case when a.oid_funcao is null then null
         else has_function_privilege('service_role', a.oid_funcao, 'EXECUTE')
    end as service_role_pode_executar
  from avaliadas a
)
select jsonb_pretty(jsonb_build_object(
  'ok', coalesce(bool_and(
    (not obrigatoria_antes_08 or presente)
    and (not presente or anon_pode_executar = false)
    and (not presente or service_role_pode_executar = true)
    and (not presente or categoria <> 'authenticated'
         or authenticated_pode_executar = true)
    and (not presente or categoria <> 'interna'
         or authenticated_pode_executar = false)
  ), false),
  'agora_banco', now(),
  'resumo', jsonb_build_object(
    'presentes', count(*) filter (where presente),
    'ausentes_opcionais', count(*) filter (
      where not presente and not obrigatoria_antes_08
    ),
    'ausentes_obrigatorias', count(*) filter (
      where not presente and obrigatoria_antes_08
    ),
    'anon_ainda_executa', count(*) filter (
      where presente and anon_pode_executar
    ),
    'authenticated_sem_execute_esperado', count(*) filter (
      where presente and categoria = 'authenticated'
        and not authenticated_pode_executar
    ),
    'internas_expostas_a_authenticated', count(*) filter (
      where presente and categoria = 'interna'
        and authenticated_pode_executar
    )
  ),
  'default_acl_funcoes_public', coalesce((
    select jsonb_agg(jsonb_build_object(
      'papel_criador', r.rolname,
      'acl', d.defaclacl::text
    ) order by r.rolname)
    from pg_default_acl d
    join pg_roles r on r.oid = d.defaclrole
    where d.defaclnamespace = 'public'::regnamespace
      and d.defaclobjtype = 'f'
  ), '[]'::jsonb),
  'funcoes', coalesce(jsonb_agg(to_jsonb(detalhes) order by assinatura), '[]'::jsonb)
)) as verificacao_pos_migration_07b
from detalhes;

rollback;
