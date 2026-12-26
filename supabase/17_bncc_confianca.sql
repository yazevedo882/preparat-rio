-- ============================================================================
-- Questões IF — migration 17: confiança da classificação BNCC
-- ----------------------------------------------------------------------------
-- ORDEM DE USO (não pular etapas):
--   1. NÃO rodar ainda. Esta migration só entra junto com o patch BNCC
--      (reclassificação de 26/12/2026), depois da conferência amostral de
--      ~150 questões aprovada pela Yasmim e com os CSVs do patch em mãos.
--   2. Backup/export do Supabase.
--   3. Rodar ESTE arquivo inteiro no Supabase > SQL Editor > New query.
--      É rerunnable: rodar de novo não duplica nem apaga dados.
--   4. Aplicar o patch por instituto (SQL idempotente gerado a partir dos
--      CSVs, um instituto por vez, com contagens antes/depois).
--   5. Rodar 17_verificacao_bncc_confianca_somente_leitura.sql e conferir.
--
-- O QUE ELA FAZ: adiciona questoes.bncc_confianca ('alta' | 'media' |
-- 'baixa'; NULL = ainda não classificado pela reclassificação). Questão em
-- 'baixa' é fila de revisão humana: a Central CEO e o relatório por
-- habilidade a excluem do ranking BNCC (lib/centralCeo.js).
-- O QUE ELA NÃO FAZ: não classifica nada, não altera bncc_codigos, assunto,
-- disciplina nem policies. Sem o patch, tudo continua NULL e o app segue
-- como hoje (a API da Central detecta a coluna e degrada sem ela).
-- ============================================================================

begin;

alter table public.questoes
  add column if not exists bncc_confianca text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'questoes_bncc_confianca_check'
      and conrelid = 'public.questoes'::regclass
  ) then
    alter table public.questoes
      add constraint questoes_bncc_confianca_check
      check (bncc_confianca is null or bncc_confianca in ('alta', 'media', 'baixa'));
  end if;
end
$$;

create index if not exists questoes_bncc_confianca_idx
  on public.questoes (bncc_confianca);

commit;
