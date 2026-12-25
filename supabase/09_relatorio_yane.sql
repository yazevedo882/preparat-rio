-- Migration 09: relatório Yane (NÃO aplicar sem aprovação da Yasmim)
-- Ordem: backup -> aplicar inteiro no SQL Editor (Database) -> verificação 09 -> preview -> só então merge/produção.
-- Preserva treino/simulado/PDF/acesso. Assunto não sai antes da entrega.
begin;
do $$ begin
 if to_regprocedure('public.eh_equipe()') is null or to_regprocedure('public.tem_recurso(text)') is null then raise exception 'Preflight: migrations anteriores ausentes'; end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='questoes' and column_name='assunto_v1') then raise exception 'Preflight: taxonomia v1/BNCC não importada'; end if;
end $$;
create table if not exists public.relatorios_yane(
 id uuid primary key default gen_random_uuid(),
 tentativa_id uuid not null unique references public.tentativas(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'aguardando_aprovacao' check(status in('aguardando_aprovacao','aprovado','recusado')),
 conteudo jsonb not null,
 gerado_em timestamptz not null default now(),
 decidido_em timestamptz, decidido_por uuid references auth.users(id) on delete set null
);
alter table public.relatorios_yane enable row level security;
revoke all on table public.relatorios_yane from public,anon;
grant select on table public.relatorios_yane to authenticated;
drop policy if exists relatorios_yane_equipe on public.relatorios_yane;
create policy relatorios_yane_equipe on public.relatorios_yane for all to authenticated using(public.eh_equipe()) with check(public.eh_equipe());
drop policy if exists relatorios_yane_aluno_aprovado on public.relatorios_yane;
create policy relatorios_yane_aluno_aprovado on public.relatorios_yane for select to authenticated using(user_id=auth.uid() and status='aprovado' and public.tem_recurso('relatorio'));

-- Remove assunto da visão pré-entrega do simulado.
create or replace function public.questoes_do_simulado(p_simulado_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare v jsonb; begin
 if not public.pode_ver_simulado(p_simulado_id) then raise exception 'Simulado não liberado para você.'; end if;
 select coalesce(jsonb_agg(item order by (item->>'numero')::int),'[]'::jsonb) into v from (
  select jsonb_build_object('numero',sq.numero,'questao_id',q.id,'instituto',q.instituto,'ano',q.ano,'disciplina',coalesce(q.disciplina_v1,q.disciplina),'enunciado',q.enunciado,'texto_apoio',q.texto_apoio,'descricao_visual',q.descricao_visual,'opcoes',q.opcoes,'imagem_url',q.imagem_url,'imagens_urls',q.imagens_urls,'imagem_pendente',q.arquivo_visual is not null and q.imagem_url is null and coalesce(cardinality(q.imagens_urls),0)=0,'anulada',q.anulada,'pontua',sq.pontua and not q.anulada,'rotulo',case when q.anulada then 'Questão anulada' end) item
  from public.simulado_questoes sq join public.questoes q on q.id=sq.questao_id where sq.simulado_id=p_simulado_id) s;
 return v; end $$;

create or replace function public.gerar_relatorio_yane(p_tentativa_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_user uuid; v_conteudo jsonb; v_id uuid;
begin
 select user_id into v_user from public.tentativas where id=p_tentativa_id and status='entregue';
 if v_user is null then raise exception 'Tentativa entregue não encontrada.'; end if;
 if not (public.eh_equipe() or (v_user=auth.uid() and public.tem_recurso('relatorio'))) then raise exception 'Sem acesso ao relatório.'; end if;
 with base as (
  select sq.numero,q.chave_estavel,coalesce(q.disciplina_v1,q.disciplina) disciplina,coalesce(q.assunto_v1,'Sem classificação v1') assunto,q.bncc_codigos,q.bncc_o_que_prova_cobra,tr.acertou,tr.resposta,
   (select count(*) from public.questoes qq where qq.assunto_v1=q.assunto_v1 and qq.chave_estavel is not null) recorrencia
  from public.tentativas t join public.simulado_questoes sq on sq.simulado_id=t.simulado_id
  join public.questoes q on q.id=sq.questao_id
  left join public.tentativa_respostas tr on tr.tentativa_id=t.id and tr.questao_id=q.id
  where t.id=p_tentativa_id and sq.pontua and not q.anulada),
 vaz as (
  select disciplina,assunto,max(bncc_o_que_prova_cobra) prova_cobra,
   coalesce((select jsonb_agg(distinct trim(codigo)) from unnest(string_to_array(coalesce((array_agg(distinct bncc_codigos))[1],''),',')) codigo where trim(codigo)<>''),'[]'::jsonb) bncc,max(recorrencia) recorrencia,
   count(*) total,count(*) filter(where acertou is false or resposta is null) erros,
   jsonb_agg(chave_estavel order by numero) filter(where acertou is false or resposta is null) evidencias
  from base group by disciplina,assunto having count(*) filter(where acertou is false or resposta is null)>0
  order by erros desc,total desc limit 3),
 reteste as (
  select case when o.acertou and n.acertou then 'acertou_de_novo' when not o.acertou and n.acertou then 'corrigiu_lacuna' when not o.acertou and not n.acertou then 'errou_de_novo' when o.acertou and not n.acertou then 'errou_primeira_vez' end caixa,count(*) total
  from public.tentativas t join public.tentativa_respostas n on n.tentativa_id=t.id
  join public.tentativa_respostas o on o.tentativa_id=t.tentativa_origem_id and o.questao_id=n.questao_id
  join public.questoes q on q.id=n.questao_id where t.id=p_tentativa_id and not q.anulada and o.acertou is not null and n.acertou is not null group by 1)
 select jsonb_build_object(
  'transparencia','Relatório gerado pela IA Yane a partir das respostas do simulado; a professora revisa e aprova antes do envio.',
  'nota',jsonb_build_object('acertos',(select count(*) filter(where acertou) from base),'total',(select count(*) from base)),
  'vazamentos',coalesce((select jsonb_agg(jsonb_build_object('disciplina',disciplina,'assunto',assunto,'erros',erros,'total',total,'o_que_prova_cobra',prova_cobra,'bncc_codigos',bncc,'recorrencia_banco',recorrencia,'evidencias',evidencias,'acao','Bloco curto de correção: 8–12 questões comentadas + mini-reteste.') order by erros desc) from vaz),'[]'::jsonb),
  'cronograma',jsonb_build_object('trilha_70','70% trilha programada da semana, revisão do simulado e conteúdo seguinte.','correcao_30','30% correção individual dos vazamentos acima, com mini-reteste.','entrega','Simulado até domingo à noite; relatório na segunda após aprovação da professora.'),
  'reteste',coalesce((select jsonb_object_agg(caixa,total) from reteste where caixa is not null),'{}'::jsonb)
 ) into v_conteudo;
 insert into public.relatorios_yane(tentativa_id,user_id,conteudo) values(p_tentativa_id,v_user,v_conteudo)
 on conflict(tentativa_id) do update set conteudo=excluded.conteudo,status='aguardando_aprovacao',gerado_em=now(),decidido_em=null,decidido_por=null returning id into v_id;
 return jsonb_build_object('relatorio_id',v_id,'status','aguardando_aprovacao','conteudo',case when public.eh_equipe() then v_conteudo else null end);
end $$;

create or replace function public.meus_relatorios_yane()
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('relatorio_id',r.id,'tentativa_id',r.tentativa_id,'status',r.status,'gerado_em',r.gerado_em,'conteudo',case when public.eh_equipe() or r.status='aprovado' then r.conteudo end) order by r.gerado_em desc),'[]'::jsonb)
 from public.relatorios_yane r where public.eh_equipe() or (r.user_id=auth.uid() and public.tem_recurso('relatorio'));
$$;
create or replace function public.decidir_relatorio_yane(p_relatorio_id uuid,p_decisao text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin if not public.eh_equipe() then raise exception 'Somente a equipe aprova relatório.'; end if;
 if p_decisao not in('aprovado','recusado') then raise exception 'Decisão inválida.'; end if;
 update public.relatorios_yane set status=p_decisao,decidido_em=now(),decidido_por=auth.uid() where id=p_relatorio_id;
 if not found then raise exception 'Relatório não encontrado.'; end if;
 return jsonb_build_object('relatorio_id',p_relatorio_id,'status',p_decisao); end $$;
revoke all on function public.gerar_relatorio_yane(uuid),public.meus_relatorios_yane(),public.decidir_relatorio_yane(uuid,text),public.questoes_do_simulado(uuid) from public,anon;
grant execute on function public.gerar_relatorio_yane(uuid),public.meus_relatorios_yane(),public.decidir_relatorio_yane(uuid,text),public.questoes_do_simulado(uuid) to authenticated;
commit;
