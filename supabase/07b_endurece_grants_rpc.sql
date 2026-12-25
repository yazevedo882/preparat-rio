-- Questões IF — endurece grants das RPCs (anon não executa)
-- ONDE RODAR: Supabase do projeto Questões IF > SQL Editor > New query,
-- fonte Database, somente depois de backup, teste funcional da migration 07
-- e aprovação da Yasmim.
-- ORDEM: 06 -> 07 -> teste funcional da 07 -> esta 07b -> verificação
-- 07b_verificacao_grants_rpc_somente_leitura.sql -> regressão -> 08.
-- Se a 08 já tiver sido aplicada fora de ordem, esta migration também cobre
-- as funções de upgrade que já existirem. A 08 neste PR já revoga anon.
--
-- Por que existe:
--   As migrations 01, 02, 07 e 08 revogavam EXECUTE de PUBLIC, mas não de
--   anon. No Supabase, anon pode ter grant explícito por default privileges;
--   revogar PUBLIC não remove esse grant. A verificação pós-07 mostrou
--   anon_pode_executar=true em liberar_matricula_manual,
--   excluir_matricula_teste, meu_acesso e pode_gerenciar_acesso.
--
-- Risco real antes desta correção:
--   As RPCs de equipe têm trava interna (pode_gerenciar_acesso/eh_equipe) e
--   as RPCs do aluno são ligadas a auth.uid(); anon com JWT anon não libera,
--   não exclui, não resgata código e não lê acesso de outro aluno por essas
--   funções. Mesmo assim, grant público em função SECURITY DEFINER é
--   superfície desnecessária: qualquer trava futura esquecida vira exposição
--   imediata. Caso concreto: matricula_vigente_upgrade(uuid), da 08, é helper
--   interna sem trava própria e aceita user_id arbitrário; ela não pode ficar
--   executável por anon/authenticated.
--
-- O que muda:
--   - anon e PUBLIC perdem EXECUTE em todas as funções do app listadas.
--   - authenticated mantém EXECUTE só nas RPCs do app e nas funções usadas
--     por RLS; a trava interna continua decidindo equipe/aluno.
--   - helper interna e funções de trigger ficam só com service_role/dono.
--   - default privileges do papel que roda esta migration deixam de conceder
--     EXECUTE automático a PUBLIC/anon/authenticated em funções futuras no
--     schema public; migration nova precisa conceder explicitamente.
-- Não muda tabela, policy, dado, plano, matrícula nem código de ativação.

begin;

-- Preflight: 07b pressupõe a base 01 + simulados 06 + liberação direta 07.
do $$
declare
  v_assinatura text;
  v_obrigatorias text[] := array[
    'public.eh_equipe()',
    'public.pode_gerenciar_acesso()',
    'public.meu_acesso()',
    'public.tem_recurso(text)',
    'public.liberar_matricula_manual(uuid,text,timestamp with time zone,timestamp with time zone,text)',
    'public.excluir_matricula_teste(uuid)',
    'public.resgatar_codigo_ativacao(text)',
    'public.meus_simulados_liberados()',
    'public.liberar_simulado_equipe(uuid,text,text,uuid,uuid,timestamp with time zone)'
  ];
begin
  foreach v_assinatura in array v_obrigatorias loop
    if to_regprocedure(v_assinatura) is null then
      raise exception
        'Preflight 07b: função esperada ausente (%). Aplique 01, 06 e 07 antes.',
        v_assinatura;
    end if;
  end loop;

  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role') then
    raise exception 'Preflight 07b: papéis anon/authenticated/service_role ausentes.';
  end if;
end;
$$;

-- RPCs do app e funções de RLS: authenticated pode chamar; a função decide.
-- Funções opcionais (assinatura antiga de listar e upgrade da 08) só entram
-- se já existirem, para a 07b poder rodar antes ou depois da 08.
do $$
declare
  v_assinatura text;
  v_oid oid;
  v_autenticadas text[] := array[
    'public.eh_equipe()',
    'public.eh_admin()',
    'public.pode_gerenciar_acesso()',
    'public.nivel_plano_atual()',
    'public.meu_acesso()',
    'public.tem_recurso(text)',
    'public.liberar_matricula_manual(uuid,text,timestamp with time zone,timestamp with time zone,text)',
    'public.gerar_codigo_ativacao(uuid,timestamp with time zone)',
    'public.resgatar_codigo_ativacao(text)',
    'public.alterar_status_matricula(uuid,text)',
    'public.listar_questoes_sem_gabarito(text,text,text,integer,integer)',
    'public.listar_questoes_sem_gabarito(text,text,text,integer,integer,integer)',
    'public.responder_questao_treino(bigint,text)',
    'public.gabarito_questoes_equipe(bigint[])',
    'public.pode_ver_simulado(uuid)',
    'public.meus_simulados_liberados()',
    'public.questoes_do_simulado(uuid)',
    'public.iniciar_tentativa(uuid,text,uuid)',
    'public.responder_tentativa(uuid,bigint,text)',
    'public.entregar_tentativa(uuid)',
    'public.liberar_simulado_equipe(uuid,text,text,uuid,uuid,timestamp with time zone)',
    'public.excluir_matricula_teste(uuid)',
    'public.solicitar_upgrade(text,text,text)',
    'public.meus_pedidos_upgrade()',
    'public.cancelar_meu_upgrade(uuid)',
    'public.pedidos_upgrade_equipe()',
    'public.decidir_upgrade(uuid,text,text,text,text)'
  ];
begin
  foreach v_assinatura in array v_autenticadas loop
    v_oid := to_regprocedure(v_assinatura);
    if v_oid is not null then
      execute format('revoke all on function %s from public, anon', v_oid::regprocedure);
      execute format(
        'grant execute on function %s to authenticated, service_role',
        v_oid::regprocedure
      );
    end if;
  end loop;
end;
$$;

-- Helper interna e triggers: ninguém chama direto pelo cliente.
-- Trigger continua disparando pelo banco; grant de cliente não é necessário.
do $$
declare
  v_assinatura text;
  v_oid oid;
  v_internas text[] := array[
    'public.matricula_vigente_upgrade(uuid)',
    'public.proteger_campos_privilegiados_profile()',
    'public.registrar_evento_matricula()',
    'public.tocar_atualizado_em()'
  ];
begin
  foreach v_assinatura in array v_internas loop
    v_oid := to_regprocedure(v_assinatura);
    if v_oid is not null then
      execute format(
        'revoke all on function %s from public, anon, authenticated',
        v_oid::regprocedure
      );
      execute format('grant execute on function %s to service_role', v_oid::regprocedure);
    end if;
  end loop;
end;
$$;

-- Função futura no schema public não nasce executável por cliente.
-- Vale para funções criadas pelo papel que executa esta migration no SQL
-- Editor; por isso a verificação pós-07b confere o default ACL resultante.
alter default privileges in schema public
  revoke execute on functions from public, anon, authenticated;

-- Pós-condição dentro da transação: se anon ainda executar alguma função
-- conhecida presente, desfaz tudo em vez de deixar correção pela metade.
do $$
declare
  v_assinatura text;
  v_oid oid;
  v_todas text[] := array[
    'public.eh_equipe()',
    'public.eh_admin()',
    'public.pode_gerenciar_acesso()',
    'public.nivel_plano_atual()',
    'public.meu_acesso()',
    'public.tem_recurso(text)',
    'public.liberar_matricula_manual(uuid,text,timestamp with time zone,timestamp with time zone,text)',
    'public.gerar_codigo_ativacao(uuid,timestamp with time zone)',
    'public.resgatar_codigo_ativacao(text)',
    'public.alterar_status_matricula(uuid,text)',
    'public.listar_questoes_sem_gabarito(text,text,text,integer,integer)',
    'public.listar_questoes_sem_gabarito(text,text,text,integer,integer,integer)',
    'public.responder_questao_treino(bigint,text)',
    'public.gabarito_questoes_equipe(bigint[])',
    'public.pode_ver_simulado(uuid)',
    'public.meus_simulados_liberados()',
    'public.questoes_do_simulado(uuid)',
    'public.iniciar_tentativa(uuid,text,uuid)',
    'public.responder_tentativa(uuid,bigint,text)',
    'public.entregar_tentativa(uuid)',
    'public.liberar_simulado_equipe(uuid,text,text,uuid,uuid,timestamp with time zone)',
    'public.excluir_matricula_teste(uuid)',
    'public.solicitar_upgrade(text,text,text)',
    'public.meus_pedidos_upgrade()',
    'public.cancelar_meu_upgrade(uuid)',
    'public.pedidos_upgrade_equipe()',
    'public.decidir_upgrade(uuid,text,text,text,text)',
    'public.matricula_vigente_upgrade(uuid)',
    'public.proteger_campos_privilegiados_profile()',
    'public.registrar_evento_matricula()',
    'public.tocar_atualizado_em()'
  ];
begin
  foreach v_assinatura in array v_todas loop
    v_oid := to_regprocedure(v_assinatura);
    if v_oid is not null
       and has_function_privilege('anon', v_oid, 'EXECUTE') then
      raise exception 'Pós-condição 07b: anon ainda executa %.', v_assinatura;
    end if;
  end loop;
end;
$$;

commit;

-- Depois: rodar supabase/07b_verificacao_grants_rpc_somente_leitura.sql
-- inteiro no SQL Editor/Database e devolver o JSON. Esperado:
-- ok=true, anon_pode_executar=false em toda função presente.
