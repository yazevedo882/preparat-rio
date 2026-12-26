-- Migration 14: corretor assistido de redação IFRN (preliminar IA + fila humana).
-- NÃO aplicar sem aprovação separada da Yasmim. Sem esta migration o app já
-- mostra a preliminar ao aluno; ela só não persiste nem aparece na fila.
-- Ordem: backup -> aplicar inteiro (Database) -> verificação 14 -> preview
-- aluno /redacao e professora /professor/redacoes -> só então merge.
-- Compatível com produção atual: temas com prova_codigo/tema_prova_codigo
-- (17 temas IFRN) e com o schema das migrations 12/13.
begin;
do $$ begin
  if to_regclass('public.redacoes_entregas') is null
     or to_regprocedure('public.eh_equipe()') is null then
    raise exception 'Preflight: migrations 12/13 ausentes';
  end if;
end $$;

alter table public.redacoes_entregas
  add column if not exists nota_preliminar_ia numeric
    check (nota_preliminar_ia is null or (nota_preliminar_ia >= 0 and nota_preliminar_ia <= 100)),
  add column if not exists correcao_ia jsonb,
  add column if not exists revisao_humana_obrigatoria boolean not null default false,
  add column if not exists correcao_ia_em timestamptz;

-- Histórico do aluno inclui a preliminar (rotulada), sem substituir nota final.
create or replace function public.minhas_redacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb; begin
  if auth.uid() is null then raise exception 'Faça login.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'instituto', instituto, 'tema_ano', tema_ano, 'forma', forma,
    'status', status, 'nota', nota, 'comentario', comentario, 'entregue_em', entregue_em,
    'nota_preliminar_ia', nota_preliminar_ia,
    'revisao_humana_obrigatoria', revisao_humana_obrigatoria
  ) order by entregue_em desc), '[]'::jsonb) into v
  from public.redacoes_entregas where user_id = auth.uid();
  return v;
end $$;

-- Fila da professora: exceções primeiro, preliminar + alertas visíveis.
create or replace function public.fila_redacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb; begin
  if not public.eh_equipe() then raise exception 'Área restrita à equipe.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'aluno_nome', p.nome, 'instituto', r.instituto, 'tema_ano', r.tema_ano,
    'forma', r.forma, 'texto', r.texto, 'foto_path', r.foto_path,
    'status', r.status, 'nota', r.nota, 'comentario', r.comentario,
    'entregue_em', r.entregue_em, 'corrigido_em', r.corrigido_em,
    'nota_preliminar_ia', r.nota_preliminar_ia, 'correcao_ia', r.correcao_ia,
    'revisao_humana_obrigatoria', r.revisao_humana_obrigatoria
  ) order by (r.status = 'corrigida'), r.revisao_humana_obrigatoria desc, r.entregue_em desc), '[]'::jsonb) into v
  from public.redacoes_entregas r
  left join public.profiles p on p.id = r.user_id;
  return v;
end $$;

revoke all on function public.minhas_redacoes() from public, anon;
revoke all on function public.fila_redacoes() from public, anon;
grant execute on function public.minhas_redacoes() to authenticated, service_role;
grant execute on function public.fila_redacoes() to authenticated, service_role;
commit;
