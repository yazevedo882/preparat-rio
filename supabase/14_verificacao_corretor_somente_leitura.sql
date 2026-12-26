-- Verificação 14 (somente leitura): rodar inteiro no Database após a migration.
select jsonb_build_object(
  'ok', (select count(*) = 4 from information_schema.columns
         where table_schema = 'public' and table_name = 'redacoes_entregas'
           and column_name in ('nota_preliminar_ia','correcao_ia','revisao_humana_obrigatoria','correcao_ia_em')),
  'entregas', (select count(*) from public.redacoes_entregas),
  'com_preliminar', (select count(*) from public.redacoes_entregas where nota_preliminar_ia is not null),
  'revisao_obrigatoria', (select count(*) from public.redacoes_entregas where revisao_humana_obrigatoria),
  'anon_minhas', has_function_privilege('anon', 'public.minhas_redacoes()', 'execute'),
  'anon_fila', has_function_privilege('anon', 'public.fila_redacoes()', 'execute')
);
