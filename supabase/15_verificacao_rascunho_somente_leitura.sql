-- Verificação 15 (somente leitura): tabela, RLS, policy do dono, sem anon.
select jsonb_build_object(
  'ok', to_regclass('public.redacoes_rascunhos') is not null
    and (select relrowsecurity from pg_class where oid = 'public.redacoes_rascunhos'::regclass)
    and not has_table_privilege('anon', 'public.redacoes_rascunhos', 'select'),
  'policies', (select count(*) from pg_policies where tablename = 'redacoes_rascunhos'),
  'rascunhos', (select count(*) from public.redacoes_rascunhos)
);
