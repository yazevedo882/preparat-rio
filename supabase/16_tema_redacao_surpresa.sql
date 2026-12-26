-- Migration 16: tema de redação é fator surpresa do simulado cronometrado.
-- NÃO aplicar sem aprovação separada da Yasmim. Sem ela, a interface já não
-- lista temas e o servidor só revela com tentativa aberta; com ela, o banco
-- também barra leitura direta dos temas e entrega fora do simulado.
-- Ordem: backup -> aplicar inteiro (Database) -> verificação 16 -> preview
-- aluno (aba Redação sem temas; tema só no simulado iniciado) -> merge.
begin;
do $$ begin
  if to_regclass('public.redacoes_temas') is null
     or to_regclass('public.tentativas') is null then
    raise exception 'Preflight: migrations 06/12 ausentes';
  end if;
end $$;

-- Aluno não lê a tabela de temas: quem entrega o tema é o servidor
-- (service_role), só com tentativa aberta. Equipe continua lendo.
drop policy if exists redacoes_temas_leitura on public.redacoes_temas;
drop policy if exists redacoes_temas_equipe on public.redacoes_temas;
create policy redacoes_temas_equipe on public.redacoes_temas
  for all to authenticated using (public.eh_equipe()) with check (public.eh_equipe());

-- Entrega só dentro do simulado iniciado: tentativa aberta do próprio
-- aluno, do simulado IFRN daquele ano. Sem treino avulso com tema visto.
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
  if p_tentativa_id is null or not exists (
    select 1 from public.tentativas t
    join public.simulados s on s.id = t.simulado_id
    where t.id = p_tentativa_id and t.user_id = auth.uid() and t.status = 'aberta'
      and upper(s.instituto) = upper(p_instituto) and s.ano = p_tema_ano
      and (p_simulado_id is null or p_simulado_id = s.id)
  ) then
    raise exception 'A redação só é entregue dentro do simulado iniciado, com o cronômetro rodando.';
  end if;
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

revoke all on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) from public, anon;
grant execute on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) to authenticated, service_role;
commit;
