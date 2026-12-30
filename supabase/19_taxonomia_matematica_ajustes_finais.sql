-- Migration 19: ajustes finais taxonomia Matematica (30 -> 31 subassuntos)
-- Aprovada por Yasmim em 29/12/2026. Patch de 9 linhas do pacote final
-- do Xara (diff-ajustes-finais.csv), cria 5.4 Geometria espacial e
-- planificacao. So colunas taxonomia_mat_*; originais intactos.
-- Guardado: aborta se qualquer codigo atual divergir do anterior.
begin;
do $$
declare n int;
begin
  select count(*) into n from public.questoes q
  join (values
    ('IFPE-2025.2-Q14','1.5'),('IFPE-2020.1-Q17','2.3'),
    ('IFRN-2011-Q33','5.3'),('IFSP-2024-A-Q29','2.5'),
    ('IFRJ-2020-Q27','2.3'),('IFSC-2020.1-Q08','2.1'),
    ('IFMG-2019-Q16','2.5'),('IFMG-2026-Q16','5.3'),
    ('IFAL-2025-Q20','5.2')
  ) as d(chave,anterior) on q.chave_estavel=d.chave
  where q.disciplina='Matemática'
    and q.taxonomia_mat_subassunto_codigo=d.anterior;
  if n <> 9 then raise exception 'preflight: %/9 codigos atuais conferem, abortando', n; end if;
end $$;

with dados(chave,ac,an,sc,sn,just) as (values
('IFPE-2025.2-Q14','2','Álgebra','2.1','Expressões e valor numérico','regra4 diferença de quadrados/fatoração algébrica decisiva'),
('IFPE-2020.1-Q17','2','Álgebra','2.1','Expressões e valor numérico','regra4 produtos notáveis decisivos, teste cego'),
('IFRN-2011-Q33','5','Geometria espacial e medidas','5.4','Geometria espacial e planificação','regra1 planos do sólido sem área/volume'),
('IFSP-2024-A-Q29','5','Geometria espacial e medidas','5.4','Geometria espacial e planificação','regra1 faces opostas de dados, geometria espacial qualitativa'),
('IFRJ-2020-Q27','1','Números e operações','1.4','Potência e raiz','regra3 cálculo altura IMC exige raiz'),
('IFSC-2020.1-Q08','1','Números e operações','1.4','Potência e raiz','regra3 isolar altura no IMC exige raiz'),
('IFMG-2019-Q16','5','Geometria espacial e medidas','5.4','Geometria espacial e planificação','regra1 planificação dado, teste cego'),
('IFMG-2026-Q16','5','Geometria espacial e medidas','5.4','Geometria espacial e planificação','regra1 vértices faces arestas sem área/volume'),
('IFAL-2025-Q20','5','Geometria espacial e medidas','5.4','Geometria espacial e planificação','regra1 identificar sólidos sem volume')
)
update public.questoes q set
  taxonomia_mat_assunto_codigo=d.ac,
  taxonomia_mat_assunto_nome=d.an,
  taxonomia_mat_subassunto_codigo=d.sc,
  taxonomia_mat_subassunto_nome=d.sn,
  taxonomia_mat_justificativa=d.just
from dados d where q.chave_estavel=d.chave;

do $$
begin
  if (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo='5.4') <> 5
     or (select count(*) from public.questoes where taxonomia_mat_subassunto_codigo is not null) <> 1652
     or (select count(*) from public.questoes where disciplina='Matemática' and taxonomia_mat_subassunto_codigo is null) <> 18
     or (select count(*) from public.questoes) <> 4960 then
    raise exception 'pos-patch: contagens divergem, rollback';
  end if;
end $$;
commit;

select jsonb_build_object(
 'nove',(select jsonb_agg(jsonb_build_object('chave',chave_estavel,'sub_cod',taxonomia_mat_subassunto_codigo,'sub_nome',taxonomia_mat_subassunto_nome) order by chave_estavel) from questoes where chave_estavel in ('IFPE-2025.2-Q14','IFPE-2020.1-Q17','IFRN-2011-Q33','IFSP-2024-A-Q29','IFRJ-2020-Q27','IFSC-2020.1-Q08','IFMG-2019-Q16','IFMG-2026-Q16','IFAL-2025-Q20')),
 'contagens',(select jsonb_object_agg(cod,n) from (select taxonomia_mat_subassunto_codigo cod,count(*) n from questoes where taxonomia_mat_subassunto_codigo in ('1.4','1.5','2.1','2.3','2.5','5.2','5.3','5.4') group by 1) s),
 'mat_total',(select count(*) from questoes where disciplina='Matemática'),
 'com_codigo',(select count(*) from questoes where taxonomia_mat_subassunto_codigo is not null),
 'fila',(select count(*) from questoes where disciplina='Matemática' and taxonomia_mat_subassunto_codigo is null),
 'alta',(select count(*) from questoes where taxonomia_mat_confianca='alta'),
 'media',(select count(*) from questoes where taxonomia_mat_confianca='media'),
 'baixa',(select count(*) from questoes where taxonomia_mat_confianca='baixa'),
 'total',(select count(*) from questoes),
 'liberacoes',(select count(*) from liberacoes_simulado),
 'hash_originais',(select md5(string_agg(id::text||'|'||coalesce(assunto,'')||'|'||coalesce(assunto_original,'')||'|'||coalesce(assunto_v1,'')||'|'||coalesce(assunto_familia,''),E'\n' order by id)) from questoes)
) as resultado;
