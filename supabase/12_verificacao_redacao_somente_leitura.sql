-- Verificação 12 (somente leitura): rodar depois da migration 12.
select jsonb_build_object(
  'ok',
    to_regclass('public.redacoes_temas') is not null
    and to_regclass('public.redacoes_entregas') is not null
    and (select count(*) from public.redacoes_temas where instituto = 'IFRN') = 4
    and (select count(*) from public.redacoes_temas where amostra_nota_maxima_status <> 'pendente_curadoria_fonte_oficial' and amostra_nota_maxima_url is null) = 0
    and exists (select 1 from storage.buckets where id = 'redacoes-alunos' and public = false)
    and not has_function_privilege('anon', 'public.registrar_redacao(text,integer,text,text,text,uuid,uuid)', 'execute')
    and not has_function_privilege('anon', 'public.fila_redacoes()', 'execute')
    and not has_table_privilege('anon', 'public.redacoes_entregas', 'select'),
  'temas_ifrn', (select count(*) from public.redacoes_temas where instituto = 'IFRN'),
  'amostras_pendentes', (select count(*) from public.redacoes_temas where amostra_nota_maxima_status = 'pendente_curadoria_fonte_oficial'),
  'entregas', (select count(*) from public.redacoes_entregas),
  'bucket_privado', (select not public from storage.buckets where id = 'redacoes-alunos')
) as verificacao_12;
