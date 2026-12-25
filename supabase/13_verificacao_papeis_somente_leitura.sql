-- Verificação somente-leitura pós-migration 13. Rodar inteiro no Database.
begin;
select jsonb_build_object(
  'ok',
    to_regprocedure('public.fila_redacoes()') is not null
    and to_regprocedure('public.registrar_redacao(text,integer,text,text,text,uuid,uuid)') is not null
    and not has_function_privilege('anon', 'public.fila_redacoes()', 'execute')
    and not has_function_privilege('anon', 'public.registrar_redacao(text,integer,text,text,text,uuid,uuid)', 'execute')
    and not has_table_privilege('anon', 'public.redacoes_entregas', 'select'),
  'entregas_total', (select count(*) from public.redacoes_entregas),
  'aguardando', (select count(*) from public.redacoes_entregas where status = 'aguardando_correcao'),
  'corrigidas_historico', (select count(*) from public.redacoes_entregas where status = 'corrigida'),
  'bucket_privado', (select not public from storage.buckets where id = 'redacoes-alunos')
) as verificacao_13;
rollback;
