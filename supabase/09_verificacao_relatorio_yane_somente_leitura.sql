begin;
select jsonb_build_object('tabela',to_regclass('public.relatorios_yane') is not null,'rpcs',to_regprocedure('public.gerar_relatorio_yane(uuid)') is not null and to_regprocedure('public.meus_relatorios_yane()') is not null,'anon_executa',has_function_privilege('anon','public.gerar_relatorio_yane(uuid)','execute'),'questoes',count(*),'com_taxonomia',count(*) filter(where assunto_v1 is not null)) from public.questoes where chave_estavel is not null;
rollback;
