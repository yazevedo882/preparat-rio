-- Verificacao somente leitura da migration 18.
select jsonb_build_object(
 'mat_total',(select count(*) from questoes where disciplina='Matemática'),
 'com_codigo',(select count(*) from questoes where taxonomia_mat_subassunto_codigo is not null),
 'fila_sem_codigo',(select count(*) from questoes where disciplina='Matemática' and taxonomia_mat_subassunto_codigo is null),
 'alta',(select count(*) from questoes where taxonomia_mat_confianca='alta'),
 'media',(select count(*) from questoes where taxonomia_mat_confianca='media'),
 'baixa',(select count(*) from questoes where taxonomia_mat_confianca='baixa'),
 'fora_mat_com_codigo',(select count(*) from questoes where disciplina<>'Matemática' and taxonomia_mat_subassunto_codigo is not null),
 'total',(select count(*) from questoes),
 'liberacoes',(select count(*) from liberacoes_simulado)
);
