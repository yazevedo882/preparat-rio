-- Rode no SQL Editor do Supabase, uma vez.
-- Quem já tem conta continua ativo; conta NOVA nasce bloqueada.
begin;
alter table profiles add column if not exists ativo boolean default true;
update profiles set ativo = true where ativo is null;
alter table profiles alter column ativo set default false;

create or replace function public.protect_is_professor()
returns trigger as $$
begin
  if auth.role() <> 'service_role' then
    if TG_OP = 'INSERT' then
      NEW.is_professor := false;
      NEW.ativo := false;
    else
      NEW.is_professor := OLD.is_professor;
      NEW.ativo := OLD.ativo;
    end if;
  end if;
  return NEW;
end;
$$ language plpgsql security definer set search_path = public;

drop policy if exists "Qualquer pessoa pode ler questões" on questoes;
drop policy if exists "Alunos ativos e professores leem questões" on questoes;
create policy "Alunos ativos e professores leem questões"
  on questoes for select to authenticated
  using (exists (select 1 from profiles p where p.id = auth.uid() and (p.ativo or p.is_professor)));
commit;

-- Conferência: liste as políticas que existem de verdade no seu banco.
select tablename, policyname, cmd, roles, qual from pg_policies where schemaname = 'public';
