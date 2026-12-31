-- Migration 22: BNCC v4 SOMENTE alta confianca + familias no relatorio Yane
-- Decisao Yasmim 31/12/2026. NAO aplicar sem: (1) CSV v4 completo
-- classificacao-consolidada-ef-em-v4.csv SHA-256
-- dfccb3348a251de321d94b56ccb40a5622e907fde84d323b7c1ca72d21574988 conferido,
-- (2) loader scripts/carregar_bncc_v4_alta.py em dry-run aprovado,
-- (3) aprovacao explicita dela. Empilhar sobre PR #21 (migrations 19-21).
-- Expand-only: colunas novas, originais e bncc_* v1 intactos.
-- Media/baixa v4 NUNCA entram: loader grava so confianca_final='alta' (500);
-- resto fica NULL e fora de ranking/relatorio.
begin;
do $$ begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='questoes' and column_name='familia_raciocinio_codigo')
 then raise exception 'Preflight: migration 20/21 (familias) ausente'; end if;
end $$;
alter table public.questoes
 add column if not exists bncc_v4_codigo text,
 add column if not exists bncc_v4_assunto text,
 add column if not exists bncc_v4_confianca text check (bncc_v4_confianca is null or bncc_v4_confianca='alta'),
 add column if not exists bncc_v4_justificativa text;
comment on column public.questoes.bncc_v4_codigo is 'BNCC v4 somente alta confianca (amostra cega 0/50); media/baixa fora por decisao 31/12/2026';

-- Yane: vazamento prioriza familia de raciocinio quando existir;
-- BNCC so bncc_v4 alta, traduzida (assunto em linguagem simples + codigo);
-- sem familia e sem BNCC alta, cai no assunto v1 sem inventar codigo.
-- Transparencia IA e aprovacao da professora preservadas (status aguardando).
create or replace function public.gerar_relatorio_yane(p_tentativa_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid; v_conteudo jsonb; v_id uuid;
begin
 select user_id into v_user from public.tentativas where id=p_tentativa_id and status='entregue';
 if v_user is null then raise exception 'Tentativa entregue nao encontrada.'; end if;
 if not (public.eh_equipe() or (v_user=auth.uid() and public.tem_recurso('relatorio'))) then raise exception 'Sem acesso ao relatorio.'; end if;
 with base as (
  select sq.numero,q.chave_estavel,coalesce(q.disciplina_v1,q.disciplina) disciplina,
   coalesce(q.assunto_v1,'Sem classificacao') assunto,
   q.familia_raciocinio_codigo fam_codigo,q.familia_raciocinio_nome fam_nome,
   q.familia_raciocinio_passo fam_passo,
   case when q.bncc_v4_confianca='alta' then q.bncc_v4_codigo end bncc_alta,
   case when q.bncc_v4_confianca='alta' then q.bncc_v4_assunto end bncc_assunto,
   tr.acertou,tr.resposta
  from public.tentativas t join public.simulado_questoes sq on sq.simulado_id=t.simulado_id
  join public.questoes q on q.id=sq.questao_id
  left join public.tentativa_respostas tr on tr.tentativa_id=t.id and tr.questao_id=q.id
  where t.id=p_tentativa_id and sq.pontua and not q.anulada),
 vaz as (
  select disciplina,
   coalesce(fam_nome,assunto) rotulo,
   case when fam_codigo is not null then 'familia' else 'assunto' end fonte,
   max(fam_passo) passo,
   (array_agg(distinct bncc_alta) filter (where bncc_alta is not null))[1] bncc_codigo,
   (array_agg(distinct bncc_assunto) filter (where bncc_assunto is not null))[1] bncc_linguagem_simples,
   count(*) total,count(*) filter(where acertou is false or resposta is null) erros,
   jsonb_agg(chave_estavel order by numero) filter(where acertou is false or resposta is null) evidencias
  from base group by disciplina,coalesce(fam_nome,assunto),case when fam_codigo is not null then 'familia' else 'assunto' end
  having count(*) filter(where acertou is false or resposta is null)>0
  order by erros desc,total desc limit 3),
 reteste as (
  select case when o.acertou and n.acertou then 'acertou_de_novo' when not o.acertou and n.acertou then 'corrigiu_lacuna' when not o.acertou and not n.acertou then 'errou_de_novo' when o.acertou and not n.acertou then 'errou_primeira_vez' end caixa,count(*) total
  from public.tentativas t join public.tentativa_respostas n on n.tentativa_id=t.id
  join public.tentativa_respostas o on o.tentativa_id=t.tentativa_origem_id and o.questao_id=n.questao_id
  join public.questoes q on q.id=n.questao_id where t.id=p_tentativa_id and not q.anulada and o.acertou is not null and n.acertou is not null group by 1)
 select jsonb_build_object(
  'transparencia','Relatorio gerado pela IA Yane a partir das respostas do simulado; a professora revisa e aprova antes do envio. Familia de raciocinio quando classificada; BNCC somente alta confianca.',
  'nota',jsonb_build_object('acertos',(select count(*) filter(where acertou) from base),'total',(select count(*) from base)),
  'vazamentos',coalesce((select jsonb_agg(jsonb_build_object('disciplina',disciplina,'assunto',rotulo,'fonte',fonte,'passo_decisivo',passo,'erros',erros,'total',total,'bncc_codigo_alta',bncc_codigo,'bncc_linguagem_simples',bncc_linguagem_simples,'evidencias',evidencias,'acao','Bloco curto de correcao: 8-12 questoes comentadas + mini-reteste.') order by erros desc) from vaz),'[]'::jsonb),
  'cronograma',jsonb_build_object('trilha_70','70% trilha programada da semana, revisao do simulado e conteudo seguinte.','correcao_30','30% correcao individual dos vazamentos acima, com mini-reteste.','entrega','Simulado ate domingo a noite; relatorio na segunda apos aprovacao da professora.'),
  'reteste',coalesce((select jsonb_object_agg(caixa,total) from reteste where caixa is not null),'{}'::jsonb)
 ) into v_conteudo;
 insert into public.relatorios_yane(tentativa_id,user_id,conteudo) values(p_tentativa_id,v_user,v_conteudo)
 on conflict(tentativa_id) do update set conteudo=excluded.conteudo,status='aguardando_aprovacao',gerado_em=now(),decidido_em=null,decidido_por=null returning id into v_id;
 return jsonb_build_object('relatorio_id',v_id,'status','aguardando_aprovacao','conteudo',case when public.eh_equipe() then v_conteudo else null end);
end $$;
revoke all on function public.gerar_relatorio_yane(uuid) from public,anon;
grant execute on function public.gerar_relatorio_yane(uuid) to authenticated;
commit;
