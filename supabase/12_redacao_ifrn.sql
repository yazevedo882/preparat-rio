-- Migration 12: redação IFRN (digitada/foto, fila de correção, bucket privado).
-- NÃO aplicar sem aprovação separada da Yasmim.
-- Ordem: backup -> aplicar inteiro (Database) -> verificação 12 -> preview
-- /redacao e /professor/redacoes -> só então merge e liberação de simulado IFRN.
-- Quem corrige e o prazo seguem decisão pendente: a fila registra
-- 'aguardando_correcao' sem prometer prazo nem nota automática.
begin;
do $$ begin
  if to_regprocedure('public.eh_equipe()') is null or to_regprocedure('public.tem_recurso(text)') is null then
    raise exception 'Preflight: migrations anteriores ausentes';
  end if;
end $$;

create table if not exists public.redacoes_temas (
  instituto text not null,
  ano integer not null,
  edital text,
  genero text,
  tema text not null,
  proposta text not null,
  tempo_total_min integer not null default 240,
  amostra_nota_maxima_status text not null default 'pendente_curadoria_fonte_oficial'
    check (amostra_nota_maxima_status in ('pendente_curadoria_fonte_oficial','publicada_fonte_oficial','autorizada_identificada')),
  amostra_nota_maxima_url text,
  primary key (instituto, ano)
);

insert into public.redacoes_temas (instituto, ano, edital, genero, tema, proposta, tempo_total_min) values
  ('IFRN', 2026, '48/2025-PROEN/IFRN', 'Artigo de opinião', 'o Brasil deve assumir um papel central no combate às mudanças climáticas?', 'Proposta completa no app (lib/redacaoTemas.js), extraída do caderno oficial.', 240),
  ('IFRN', 2025, '23/2024-PROEN/IFRN', 'artigo de opinião', 'O uso de celulares deve ser proibido nas escolas brasileiras?', 'Proposta completa no app (lib/redacaoTemas.js), extraída do caderno oficial.', 240),
  ('IFRN', 2024, '78/2023-PROEN/IFRN', 'Artigo de opinião', 'A responsabilidade pela preservação da Amazônia é de todos os países?', 'Proposta completa no app (lib/redacaoTemas.js), extraída do caderno oficial.', 240),
  ('IFRN', 2023, '40/2022-PROEN/IFRN', 'Artigo de opinião', 'A Lei das Cotas privilegia pretos e pardos em detrimento dos direitos dos brancos, tornando desigual a disputa por uma vaga nas universidades?', 'Proposta completa no app (lib/redacaoTemas.js), extraída do caderno oficial.', 240)
on conflict (instituto, ano) do nothing;

create table if not exists public.redacoes_entregas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  instituto text not null,
  tema_ano integer not null,
  tentativa_id uuid references public.tentativas(id) on delete set null,
  simulado_id uuid references public.simulados(id) on delete set null,
  forma text not null check (forma in ('digitada','foto')),
  texto text,
  foto_path text,
  status text not null default 'aguardando_correcao'
    check (status in ('aguardando_correcao','corrigida')),
  nota numeric check (nota is null or (nota >= 0 and nota <= 100)),
  comentario text,
  corrigido_por uuid references auth.users(id) on delete set null,
  entregue_em timestamptz not null default now(),
  corrigido_em timestamptz,
  check ((forma = 'digitada') or (foto_path is not null)),
  foreign key (instituto, tema_ano) references public.redacoes_temas(instituto, ano)
);

alter table public.redacoes_temas enable row level security;
alter table public.redacoes_entregas enable row level security;

drop policy if exists redacoes_temas_leitura on public.redacoes_temas;
create policy redacoes_temas_leitura on public.redacoes_temas
  for select to authenticated using (public.tem_recurso('simulado') or public.eh_equipe());
drop policy if exists redacoes_temas_equipe on public.redacoes_temas;
create policy redacoes_temas_equipe on public.redacoes_temas
  for all to authenticated using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists redacoes_entregas_aluno on public.redacoes_entregas;
create policy redacoes_entregas_aluno on public.redacoes_entregas
  for select to authenticated using (user_id = auth.uid());
drop policy if exists redacoes_entregas_equipe on public.redacoes_entregas;
create policy redacoes_entregas_equipe on public.redacoes_entregas
  for all to authenticated using (public.eh_equipe()) with check (public.eh_equipe());

revoke all on public.redacoes_temas, public.redacoes_entregas from public, anon;
grant select on public.redacoes_temas, public.redacoes_entregas to authenticated, service_role;

-- Bucket privado das fotos: pasta = user_id do aluno.
insert into storage.buckets (id, name, public)
values ('redacoes-alunos', 'redacoes-alunos', false)
on conflict (id) do update set public = false;

drop policy if exists redacoes_alunos_insert on storage.objects;
create policy redacoes_alunos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'redacoes-alunos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.tem_recurso('simulado'));
drop policy if exists redacoes_alunos_select on storage.objects;
create policy redacoes_alunos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'redacoes-alunos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.eh_equipe()));
drop policy if exists redacoes_alunos_update on storage.objects;
create policy redacoes_alunos_update on storage.objects
  for update to authenticated
  using (bucket_id = 'redacoes-alunos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'redacoes-alunos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists redacoes_alunos_delete on storage.objects;
create policy redacoes_alunos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'redacoes-alunos'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.eh_equipe()));

create or replace function public.registrar_redacao(
  p_instituto text, p_tema_ano integer, p_forma text,
  p_texto text default null, p_foto_path text default null,
  p_tentativa_id uuid default null, p_simulado_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Faça login para entregar a redação.'; end if;
  if not (public.eh_equipe() or public.tem_recurso('simulado')) then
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

create or replace function public.minhas_redacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb; begin
  if auth.uid() is null then raise exception 'Faça login.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'instituto', instituto, 'tema_ano', tema_ano, 'forma', forma,
    'status', status, 'nota', nota, 'comentario', comentario, 'entregue_em', entregue_em
  ) order by entregue_em desc), '[]'::jsonb) into v
  from public.redacoes_entregas where user_id = auth.uid();
  return v;
end $$;

create or replace function public.fila_redacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb; begin
  if not public.eh_equipe() then raise exception 'Área restrita à equipe.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'aluno_nome', p.nome, 'instituto', r.instituto, 'tema_ano', r.tema_ano,
    'forma', r.forma, 'texto', r.texto, 'foto_path', r.foto_path, 'entregue_em', r.entregue_em
  ) order by r.entregue_em), '[]'::jsonb) into v
  from public.redacoes_entregas r
  left join public.profiles p on p.id = r.user_id
  where r.status = 'aguardando_correcao';
  return v;
end $$;

create or replace function public.corrigir_redacao(p_redacao_id uuid, p_nota numeric default null, p_comentario text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not public.eh_equipe() then raise exception 'Área restrita à equipe.'; end if;
  if p_nota is not null and (p_nota < 0 or p_nota > 100) then raise exception 'Nota fora de 0-100.'; end if;
  update public.redacoes_entregas
     set status = 'corrigida', nota = p_nota, comentario = p_comentario,
         corrigido_por = auth.uid(), corrigido_em = now()
   where id = p_redacao_id;
  if not found then raise exception 'Redação não encontrada.'; end if;
  return jsonb_build_object('id', p_redacao_id, 'status', 'corrigida');
end $$;

revoke all on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) from public, anon;
revoke all on function public.minhas_redacoes() from public, anon;
revoke all on function public.fila_redacoes() from public, anon;
revoke all on function public.corrigir_redacao(uuid,numeric,text) from public, anon;
grant execute on function public.registrar_redacao(text,integer,text,text,text,uuid,uuid) to authenticated, service_role;
grant execute on function public.minhas_redacoes() to authenticated, service_role;
grant execute on function public.fila_redacoes() to authenticated, service_role;
grant execute on function public.corrigir_redacao(uuid,numeric,text) to authenticated, service_role;
commit;
