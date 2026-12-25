-- Migration 13: papéis aluno/professora nas redações.
-- NÃO aplicar sem aprovação separada da Yasmim.
-- Ordem: backup -> aplicar inteiro (Database) -> verificação 13 ->
-- preview professora /professor/redacoes (fila + histórico) e aluno
-- /redacao (enviar + feedback) -> só então merge.
-- Antes desta migration a tela da professora já funciona com a fila de
-- aguardando (migration 12); o histórico de corrigidas só aparece depois.
begin;
do $$ begin
  if to_regprocedure('public.eh_equipe()') is null
     or to_regprocedure('public.fila_redacoes()') is null
     or to_regclass('public.redacoes_entregas') is null then
    raise exception 'Preflight: migration 12 ausente';
  end if;
end $$;

-- Professora recebe e corrige; não envia redação como aluna.
create or replace function public.registrar_redacao(
  p_instituto text, p_tema_ano integer, p_forma text,
  p_texto text default null, p_foto_path text default null,
  p_tentativa_id uuid default null, p_simulado_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Faça login para entregar a redação.'; end if;
  if public.eh_equipe() then
    raise exception 'Conta da professora não envia redação. Redações recebidas ficam em /professor/redacoes.';
  end if;
  if not public.tem_recurso('simulado') then
    raise exception 'Seu plano não inclui simulados/redação.';
  end if;
  if p_forma not in ('digitada','foto') then raise exception 'Forma de entrega inválida.'; end if;
  if p_forma = 'foto' and (p_foto_path is null or split_part(p_foto_path, '/', 1) <> auth.uid()::text) then
    raise exception 'Foto fora da pasta do aluno.';
  end if;
  if p_tentativa_id is not null and not exists (
    select 1 from public.tentativas t where t.id = p_tentativa_id and t.user_id = auth.uid()
  ) then raise exception 'Tentativa não encontrada para este aluno.'; end if;
  if not exists (select 1 from public.redacoes_temas where instituto = upper(p_instituto) and ano = p_tema_ano) then
    raise exception 'Tema de redação não cadastrado.';
  end if;
  insert into public.redacoes_entregas (user_id, instituto, tema_ano, tentativa_id, simulado_id, forma, texto, foto_path)
  values (auth.uid(), upper(p_instituto), p_tema_ano, p_tentativa_id, p_simulado_id, p_forma,
          case when p_forma = 'digitada' then p_texto end,
          case when p_forma = 'foto' then p_foto_path end)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', 'aguardando_correcao');
end $$;

-- Fila da professora: aguardando primeiro, depois histórico de corrigidas
-- com nota/comentário já dados (feedback editável pela mesma RPC de correção).
create or replace function public.fila_redacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb; begin
  if not public.eh_equipe() then raise exception 'Área restrita à equipe.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'aluno_nome', p.nome, 'instituto', r.instituto, 'tema_ano', r.tema_ano,
    'forma', r.forma, 'texto', r.texto, 'foto_path', r.foto_path,
    'status', r.status, 'nota', r.nota, 'comentario', r.comentario,
    'entregue_em', r.entregue_em, 'corrigido_em', r.corrigido_em
  ) order by (r.status = 'corrigida'), r.entregue_em desc), '[]'::jsonb) into v
  from public.redacoes_entregas r
  left join public.profiles p on p.id = r.user_id;
  return v;
end $$;

-- Foto de redação: só aluno envia na própria pasta; equipe só lê.
drop policy if exists redacoes_alunos_insert on storage.objects;
create policy redacoes_alunos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'redacoes-alunos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not public.eh_equipe()
    and public.tem_recurso('simulado'));

revoke all on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) from public, anon;
revoke all on function public.fila_redacoes() from public, anon;
grant execute on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) to authenticated, service_role;
grant execute on function public.fila_redacoes() to authenticated, service_role;
commit;
