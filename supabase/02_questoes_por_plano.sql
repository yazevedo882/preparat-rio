-- Questões IF — porteira de questoes por plano
-- Rodar SOMENTE depois de 01_acesso_por_plano.sql e depois de criar matrícula
-- para todo aluno antigo que hoje está com profiles.ativo = true.
--
-- Esta migration troca a regra atual "aluno ativo lê questões" por
-- "quem tem recurso banco no plano (ou é equipe) lê questões".
--
-- Atenção: consulta direta à tabela ainda devolve a coluna correta para quem
-- tem plano. Para simulado, o app/API não pode selecionar correta/explicacao
-- antes da entrega. Use listar_questoes_sem_gabarito() e só revele resposta
-- depois, por responder_questao_treino() ou pela correção do simulado.

begin;

do $$
declare
  v_sem_matricula integer;
begin
  if to_regprocedure('public.tem_recurso(text)') is null then
    raise exception 'Rode 01_acesso_por_plano.sql antes desta migration.';
  end if;

  select count(*) into v_sem_matricula
  from public.profiles p
  where coalesce(p.ativo, false) = true
    and coalesce(p.role, 'aluno') = 'aluno'
    and not exists (
      select 1
      from public.matriculas m
      where m.user_id = p.id
        and m.status = 'ativa'
        and m.inicio_em <= now()
        and m.fim_em > now()
    );

  if v_sem_matricula > 0 then
    raise exception
      'Há % aluno(s) ativo(s) sem matrícula vigente. Crie as matrículas antes de trocar a porteira de questoes.',
      v_sem_matricula;
  end if;
end
$$;

alter table public.questoes enable row level security;

drop policy if exists "Aluno ativo ou professor pode ler questões" on public.questoes;
drop policy if exists "Alunos ativos e professores leem questões" on public.questoes;
drop policy if exists "Alunos ativos podem ler questões" on public.questoes;
drop policy if exists "Qualquer pessoa pode ler questões" on public.questoes;
-- Manter "Ocultar questões anuladas": é RESTRICTIVE (NOT anulada), ou seja,
-- filtro adicional, não liberação de acesso.
drop policy if exists questoes_select_plano_ou_equipe on public.questoes;
create policy questoes_select_plano_ou_equipe
on public.questoes for select to authenticated
using (public.tem_recurso('banco'));

drop policy if exists "Apenas professor pode cadastrar questões" on public.questoes;
drop policy if exists "Professores podem cadastrar questões" on public.questoes;
drop policy if exists "Qualquer pessoa pode cadastrar questões" on public.questoes;
drop policy if exists questoes_insert_equipe on public.questoes;
create policy questoes_insert_equipe
on public.questoes for insert to authenticated
with check (public.eh_equipe());

drop policy if exists "Professores podem editar questões" on public.questoes;
drop policy if exists questoes_update_equipe on public.questoes;
create policy questoes_update_equipe
on public.questoes for update to authenticated
using (public.eh_equipe())
with check (public.eh_equipe());

drop policy if exists questoes_delete_admin on public.questoes;
create policy questoes_delete_admin
on public.questoes for delete to authenticated
using (public.eh_admin());

revoke all on public.questoes from anon;
grant select, insert, update, delete on public.questoes to authenticated;
grant all on public.questoes to service_role;

create or replace function public.listar_questoes_sem_gabarito(
  p_instituto text default null,
  p_disciplina text default null,
  p_assunto text default null,
  p_ano integer default null,
  p_limite integer default 50
)
returns table (
  id bigint,
  instituto text,
  ano integer,
  disciplina text,
  assunto text,
  enunciado text,
  opcoes jsonb,
  imagem_url text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    q.id,
    q.instituto,
    q.ano,
    q.disciplina,
    q.assunto,
    q.enunciado,
    q.opcoes,
    q.imagem_url
  from public.questoes q
  where public.tem_recurso('banco')
    and q.anulada is false
    and (p_instituto is null or q.instituto = p_instituto)
    and (p_disciplina is null or q.disciplina = p_disciplina)
    and (p_assunto is null or q.assunto = p_assunto)
    and (p_ano is null or q.ano = p_ano)
  order by q.ano desc, q.id
  limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;

create or replace function public.responder_questao_treino(
  p_questao_id bigint,
  p_resposta text
)
returns table (
  questao_id bigint,
  acertou boolean,
  correta text,
  explicacao text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_correta text;
  v_explicacao text;
begin
  if not public.tem_recurso('treino') then
    raise exception 'Seu plano não inclui treino de questões.';
  end if;

  select q.correta, q.explicacao
  into v_correta, v_explicacao
  from public.questoes q
  where q.id = p_questao_id
    and q.anulada is false;

  if not found then
    raise exception 'Questão não encontrada.';
  end if;

  return query
  select
    p_questao_id,
    upper(btrim(coalesce(p_resposta, ''))) = upper(btrim(v_correta)),
    v_correta,
    v_explicacao;
end;
$$;

revoke all on function public.listar_questoes_sem_gabarito(text, text, text, integer, integer) from public;
revoke all on function public.responder_questao_treino(bigint, text) from public;
grant execute on function public.listar_questoes_sem_gabarito(text, text, text, integer, integer) to authenticated, service_role;
grant execute on function public.responder_questao_treino(bigint, text) to authenticated, service_role;

commit;

-- Etapa final, só depois que o app parar de consultar public.questoes direto:
-- revoke select on public.questoes from authenticated;
-- drop policy if exists questoes_select_plano_ou_equipe on public.questoes;
-- Aí o aluno só recebe questão pelas RPCs/API, sem gabarito vazando na consulta.
