-- Verificacao somente leitura migration 22 (BNCC v4 alta + familias Yane)
select (select count(*) from public.questoes) questoes,
(select count(*) from public.questoes where bncc_v4_confianca='alta') bncc_v4_alta,
(select count(*) from public.questoes where bncc_v4_confianca is not null and bncc_v4_confianca<>'alta') bncc_v4_nao_alta,
(select count(*) from public.liberacoes_simulado) liberacoes,
(select md5(string_agg(id::text||'|'||coalesce(chave_estavel,'')||'|'||coalesce(assunto_original,'')||'|'||coalesce(habilidade,'')||'|'||coalesce(assunto,''),',' order by id)) from public.questoes) hash_originais;
-- esperado: 4960, 500, 0, 3, 02fd3da91faa15fbec0993ec0b46d3fc
