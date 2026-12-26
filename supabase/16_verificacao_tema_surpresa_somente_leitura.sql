-- Verificação 16 (somente leitura): policy de temas só equipe, anon sem execute.
select jsonb_build_object(
  'ok', not exists (select 1 from pg_policies
                     where tablename = 'redacoes_temas' and policyname = 'redacoes_temas_leitura')
    and not has_function_privilege('anon',
      'public.registrar_redacao(text,integer,text,text,text,uuid,uuid)', 'execute'),
  'policies_temas', (select count(*) from pg_policies where tablename = 'redacoes_temas')
);
