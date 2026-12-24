alter table public.qif_estudos
  add column if not exists relatorios jsonb not null default '[]'::jsonb,
  add column if not exists prova_data date;
insert into storage.buckets (id, name, public) values ('editais', 'editais', false) on conflict do nothing;
create policy "aluno acessa o proprio edital" on storage.objects for all to authenticated
  using (bucket_id = 'editais' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'editais' and (storage.foldername(name))[1] = auth.uid()::text);
