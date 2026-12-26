-- Migration 15: autosave do rascunho de redação na conta do aluno.
-- NÃO aplicar sem aprovação separada da Yasmim. Sem esta migration o app
-- salva só neste aparelho (localStorage) e restaura ao voltar; com ela, o
-- rascunho também fica na conta e restaura em outro aparelho.
-- Ordem: backup -> aplicar inteiro (Database) -> verificação 15 -> preview
-- aluno (escrever, sair, voltar, cair internet) -> só então merge.
begin;
do $$ begin
  if to_regclass('public.redacoes_entregas') is null then
    raise exception 'Preflight: migration 12 ausente';
  end if;
end $$;

create table if not exists public.redacoes_rascunhos (
  user_id uuid not null references auth.users(id) on delete cascade,
  instituto text not null,
  tema_codigo text not null,
  tentativa_codigo text not null default 'treino',
  texto text not null default '',
  campos jsonb not null default '{}'::jsonb,
  atualizado_em bigint not null,
  primary key (user_id, instituto, tema_codigo, tentativa_codigo)
);

alter table public.redacoes_rascunhos enable row level security;
drop policy if exists rascunho_proprio on public.redacoes_rascunhos;
create policy rascunho_proprio on public.redacoes_rascunhos
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.redacoes_rascunhos from public, anon;
grant select, insert, update, delete on public.redacoes_rascunhos to authenticated, service_role;
commit;
