-- Verificação somente leitura da migration 17 + patch BNCC.
-- Rodar no Supabase > SQL Editor depois de aplicar. Não altera nada.
-- Esperado após o patch completo (reclassificação 26/12/2026, 4.558 chaves):
-- alta 1.655 · media 2.827 · baixa 76 nas chaves do patch; questões fora do
-- patch (antigas/sem chave) ficam NULL. Divergência = parar e conferir
-- instituto a instituto antes de liberar relatório por habilidade.
select
  coalesce(bncc_confianca, '(null)') as bncc_confianca,
  count(*) as questoes,
  count(*) filter (where chave_estavel is not null) as com_chave,
  count(*) filter (where bncc_codigos is not null and btrim(bncc_codigos) <> '') as com_codigo
from public.questoes
group by 1
order by 1;
