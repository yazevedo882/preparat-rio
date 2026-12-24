create table if not exists public.qif_estudos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  agenda jsonb not null default '[]'::jsonb,
  continuar jsonb
);
alter table public.qif_estudos enable row level security;
create policy "aluno acessa o proprio estudo" on public.qif_estudos
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
