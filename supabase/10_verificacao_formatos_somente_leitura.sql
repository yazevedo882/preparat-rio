begin;
select jsonb_build_object(
 'questoes', (select count(*) from public.questoes),
 'quatro_opcoes', (select count(*) from public.questoes where jsonb_array_length(opcoes)=4),
 'cinco_opcoes', (select count(*) from public.questoes where jsonb_array_length(opcoes)=5),
 'invalidas', (select count(*) from public.questoes where jsonb_array_length(opcoes) not in (4,5) or (not anulada and position(upper(substring(btrim(correta) from '^[A-Ea-e]')) in 'ABCDE') > jsonb_array_length(opcoes))),
 'constraint', exists(select 1 from pg_constraint where conname='questoes_opcoes_correta_check')
) as verificacao;
rollback;
