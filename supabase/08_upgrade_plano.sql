-- Questões IF — upgrade de plano pedido pelo aluno, pagando a diferença
-- ONDE RODAR: Supabase do projeto Questões IF > SQL Editor > New query,
-- fonte Database, somente depois de backup e aprovação da Yasmim.
-- ORDEM: diagnóstico -> backup -> migrations 06, 07 e 07b -> esta migration 08 ->
-- verificação no fim deste arquivo -> reteste sem plano/Treino/Autônomo/professora.
--
-- Desenho:
--   1. Aluno com plano ativo pede upgrade só para plano superior.
--   2. Diferença = preço do plano destino - preço do plano atual, na
--      modalidade escolhida (mensal ou ciclo). Não é proporcional aos dias
--      restantes e não prorroga a data final da matrícula.
--   3. Pagamento da diferença é externo nesta etapa. Checkout Hotmart cheio
--      NÃO confirma diferença paga; não há webhook/cupom inventado aqui.
--   4. Professora confirma o pagamento e aprova. A aprovação atualiza a
--      MESMA matrícula ativa: não cria segunda matrícula, não apaga respostas,
--      tentativas, perfil ou instituto_alvo.
--   5. Sem downgrade nesta migration.

begin;

-- Preflight: schema real precisa ter a base das migrations 01/07.
do $$
begin
  if to_regclass('public.planos') is null
     or to_regclass('public.matriculas') is null
     or to_regclass('public.profiles') is null then
    raise exception 'Preflight 08: tabela esperada ausente (planos/matriculas/profiles). Rode o diagnóstico antes.';
  end if;

  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = 'pode_gerenciar_acesso'
  ) then
    raise exception 'Preflight 08: pode_gerenciar_acesso() ausente. A migration 01 precisa estar aplicada.';
  end if;

  if not exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = 'meu_acesso'
  ) then
    raise exception 'Preflight 08: meu_acesso() ausente. A migration 01 precisa estar aplicada.';
  end if;
end;
$$;

-- Preços oficiais fechados em 23/12/2026, em centavos para não usar float.
alter table public.planos
  add column if not exists preco_mensal_centavos integer,
  add column if not exists preco_ciclo_centavos integer;

insert into public.planos (
  codigo, nome, nivel, descricao, ativo, preco_mensal_centavos, preco_ciclo_centavos
)
values
  ('treino', 'Treino', 1, 'Banco de questões, treino e histórico básico.', true, 4700, 12700),
  ('autonomo', 'Autônomo', 2, 'Treino + simulado, relatório, cronograma e aulas gravadas.', true, 15000, 39700),
  ('completo', 'Completo', 3, 'Autônomo + correção ao vivo e acompanhamento.', true, 24700, 69700)
on conflict (codigo) do update
set nome = excluded.nome,
    nivel = excluded.nivel,
    descricao = excluded.descricao,
    ativo = true,
    preco_mensal_centavos = excluded.preco_mensal_centavos,
    preco_ciclo_centavos = excluded.preco_ciclo_centavos,
    atualizado_em = now();

do $$
begin
  if exists (
    select 1 from public.planos
    where codigo in ('treino', 'autonomo', 'completo')
      and (preco_mensal_centavos is null or preco_ciclo_centavos is null
           or preco_mensal_centavos <= 0 or preco_ciclo_centavos <= 0)
  ) then
    raise exception 'Preflight 08: preço mensal/ciclo ausente ou inválido em planos.';
  end if;
end;
$$;

-- Auditoria de matrícula pode não existir se a 01 foi aplicada parcialmente.
create table if not exists public.matriculas_eventos (
  id uuid primary key default gen_random_uuid(),
  matricula_id uuid not null references public.matriculas(id) on delete cascade,
  ator_id uuid references auth.users(id) on delete set null,
  acao text not null,
  dados jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create index if not exists matriculas_eventos_matricula_idx
  on public.matriculas_eventos (matricula_id, criado_em desc);

alter table public.matriculas_eventos enable row level security;
drop policy if exists matriculas_eventos_select_equipe on public.matriculas_eventos;
create policy matriculas_eventos_select_equipe
on public.matriculas_eventos for select to authenticated
using (public.eh_equipe());
revoke all on public.matriculas_eventos from anon, authenticated;
grant select on public.matriculas_eventos to authenticated;
grant all on public.matriculas_eventos to service_role;

create table if not exists public.pedidos_upgrade (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  matricula_id uuid not null references public.matriculas(id) on delete cascade,
  plano_origem text not null references public.planos(codigo),
  plano_destino text not null references public.planos(codigo),
  modalidade text not null check (modalidade in ('mensal', 'ciclo')),
  diferenca_centavos integer not null check (diferenca_centavos > 0),
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovado', 'recusado', 'cancelado', 'expirado')),
  pagamento_metodo text,
  pagamento_referencia text,
  observacoes_aluno text,
  observacoes_equipe text,
  decidido_por uuid references auth.users(id) on delete set null,
  decidido_em timestamptz,
  aplicado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (plano_origem <> plano_destino)
);

create index if not exists pedidos_upgrade_status_criado_idx
  on public.pedidos_upgrade (status, criado_em desc);
create index if not exists pedidos_upgrade_user_criado_idx
  on public.pedidos_upgrade (user_id, criado_em desc);
create unique index if not exists pedidos_upgrade_um_pendente_por_aluno_uidx
  on public.pedidos_upgrade (user_id)
  where status = 'pendente';

drop trigger if exists pedidos_upgrade_tocar_atualizado_em on public.pedidos_upgrade;
create trigger pedidos_upgrade_tocar_atualizado_em
before update on public.pedidos_upgrade
for each row execute function public.tocar_atualizado_em();

alter table public.pedidos_upgrade enable row level security;
drop policy if exists pedidos_upgrade_select_proprio_ou_equipe on public.pedidos_upgrade;
create policy pedidos_upgrade_select_proprio_ou_equipe
on public.pedidos_upgrade for select to authenticated
using (user_id = auth.uid() or public.eh_equipe());

-- Escrita só pelas RPCs abaixo. Sem insert/update/delete direto do cliente.
revoke all on public.pedidos_upgrade from anon, authenticated;
grant select on public.pedidos_upgrade to authenticated;
grant all on public.pedidos_upgrade to service_role;

-- Matrícula vigente que meu_acesso() enxerga: maior nível, depois maior fim.
create or replace function public.matricula_vigente_upgrade(p_user_id uuid)
returns table (
  matricula_id uuid,
  plano_codigo text,
  plano_nivel integer,
  inicio_em timestamptz,
  fim_em timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id, m.plano_codigo, p.nivel, m.inicio_em, m.fim_em
  from public.matriculas m
  join public.planos p on p.codigo = m.plano_codigo
  where m.user_id = p_user_id
    and m.status = 'ativa'
    and m.inicio_em <= now()
    and m.fim_em > now()
    and p.ativo = true
  order by p.nivel desc, m.fim_em desc, m.criado_em desc
  limit 1;
$$;

create or replace function public.solicitar_upgrade(
  p_plano_destino text,
  p_modalidade text,
  p_observacoes text default null
)
returns table (
  pedido_id uuid,
  plano_origem text,
  plano_destino text,
  modalidade text,
  diferenca_centavos integer,
  status text,
  fim_em timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_destino text := lower(btrim(coalesce(p_plano_destino, '')));
  v_modalidade text := lower(btrim(coalesce(p_modalidade, '')));
  v_atual record;
  v_destino_nivel integer;
  v_preco_origem integer;
  v_preco_destino integer;
  v_diferenca integer;
  v_pendente public.pedidos_upgrade%rowtype;
  v_pedido public.pedidos_upgrade%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Faça login antes de pedir upgrade.';
  end if;

  if exists (
    select 1 from public.profiles
    where id = auth.uid()
      and (role in ('professor', 'admin') or coalesce(is_professor, false) = true)
  ) then
    raise exception 'Conta da equipe não pede upgrade de aluno.';
  end if;

  if v_modalidade not in ('mensal', 'ciclo') then
    raise exception 'Modalidade de upgrade inválida: use mensal ou ciclo.';
  end if;

  select * into v_atual
  from public.matricula_vigente_upgrade(auth.uid());

  if not found then
    raise exception 'Upgrade exige plano ativo. Sem plano, use ativação/liberação primeiro.';
  end if;

  select nivel,
         case when v_modalidade = 'ciclo' then preco_ciclo_centavos else preco_mensal_centavos end
    into v_destino_nivel, v_preco_destino
  from public.planos
  where codigo = v_destino and ativo = true;

  if not found then
    raise exception 'Plano destino inválido ou inativo: %', p_plano_destino;
  end if;

  if v_destino_nivel <= v_atual.plano_nivel then
    raise exception 'Upgrade só para plano superior ao atual. Downgrade não está disponível.';
  end if;

  select case when v_modalidade = 'ciclo' then preco_ciclo_centavos else preco_mensal_centavos end
    into v_preco_origem
  from public.planos
  where codigo = v_atual.plano_codigo;

  v_diferenca := v_preco_destino - v_preco_origem;
  if v_diferenca is null or v_diferenca <= 0 then
    raise exception 'Diferença de upgrade inválida. Confira os preços dos planos.';
  end if;

  select * into v_pendente
  from public.pedidos_upgrade
  where user_id = auth.uid() and status = 'pendente'
  for update;

  if found then
    if v_pendente.plano_destino = v_destino
       and v_pendente.modalidade = v_modalidade
       and v_pendente.matricula_id = v_atual.matricula_id then
      return query select v_pendente.id, v_pendente.plano_origem,
        v_pendente.plano_destino, v_pendente.modalidade,
        v_pendente.diferenca_centavos, v_pendente.status, v_atual.fim_em;
      return;
    end if;
    raise exception 'Já existe um pedido de upgrade pendente. Cancele o anterior antes de pedir outro.';
  end if;

  insert into public.pedidos_upgrade (
    user_id, matricula_id, plano_origem, plano_destino, modalidade,
    diferenca_centavos, observacoes_aluno
  )
  values (
    auth.uid(), v_atual.matricula_id, v_atual.plano_codigo, v_destino,
    v_modalidade, v_diferenca, nullif(btrim(coalesce(p_observacoes, '')), '')
  )
  returning * into v_pedido;

  insert into public.matriculas_eventos (matricula_id, ator_id, acao, dados)
  values (
    v_atual.matricula_id, auth.uid(), 'upgrade_solicitado',
    jsonb_build_object(
      'pedido_id', v_pedido.id,
      'plano_origem', v_pedido.plano_origem,
      'plano_destino', v_pedido.plano_destino,
      'modalidade', v_pedido.modalidade,
      'diferenca_centavos', v_pedido.diferenca_centavos
    )
  );

  return query select v_pedido.id, v_pedido.plano_origem, v_pedido.plano_destino,
    v_pedido.modalidade, v_pedido.diferenca_centavos, v_pedido.status, v_atual.fim_em;
end;
$$;

create or replace function public.meus_pedidos_upgrade()
returns table (
  pedido_id uuid,
  plano_origem text,
  plano_destino text,
  modalidade text,
  diferenca_centavos integer,
  status text,
  criado_em timestamptz,
  decidido_em timestamptz,
  aplicado_em timestamptz,
  observacoes_equipe text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select id, plano_origem, plano_destino, modalidade, diferenca_centavos,
         status, criado_em, decidido_em, aplicado_em, observacoes_equipe
  from public.pedidos_upgrade
  where user_id = auth.uid()
  order by criado_em desc
  limit 20;
$$;

create or replace function public.cancelar_meu_upgrade(p_pedido_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_matricula_id uuid;
begin
  update public.pedidos_upgrade
  set status = 'cancelado',
      decidido_em = now(),
      observacoes_equipe = coalesce(observacoes_equipe, 'Cancelado pelo aluno.')
  where id = p_pedido_id
    and user_id = auth.uid()
    and status = 'pendente'
  returning matricula_id into v_matricula_id;

  if not found then
    raise exception 'Pedido pendente não encontrado para esta conta.';
  end if;

  insert into public.matriculas_eventos (matricula_id, ator_id, acao, dados)
  values (v_matricula_id, auth.uid(), 'upgrade_cancelado',
          jsonb_build_object('pedido_id', p_pedido_id));

  return p_pedido_id;
end;
$$;

create or replace function public.pedidos_upgrade_equipe()
returns table (
  pedido_id uuid,
  user_id uuid,
  nome text,
  email text,
  instituto_alvo text,
  plano_origem text,
  plano_destino text,
  modalidade text,
  diferenca_centavos integer,
  status text,
  inicio_em timestamptz,
  fim_em timestamptz,
  observacoes_aluno text,
  pagamento_metodo text,
  pagamento_referencia text,
  criado_em timestamptz,
  decidido_em timestamptz,
  aplicado_em timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.eh_equipe() then
    raise exception 'Somente a equipe pode ver pedidos de upgrade.';
  end if;

  return query
  select pu.id, pu.user_id, p.nome, p.email, p.instituto_alvo,
         pu.plano_origem, pu.plano_destino, pu.modalidade,
         pu.diferenca_centavos, pu.status, m.inicio_em, m.fim_em,
         pu.observacoes_aluno, pu.pagamento_metodo, pu.pagamento_referencia,
         pu.criado_em, pu.decidido_em, pu.aplicado_em
  from public.pedidos_upgrade pu
  join public.profiles p on p.id = pu.user_id
  join public.matriculas m on m.id = pu.matricula_id
  order by case when pu.status = 'pendente' then 0 else 1 end,
           pu.criado_em desc
  limit 100;
end;
$$;

create or replace function public.decidir_upgrade(
  p_pedido_id uuid,
  p_decisao text,
  p_pagamento_metodo text default null,
  p_pagamento_referencia text default null,
  p_observacoes text default null
)
returns table (
  pedido_id uuid,
  status text,
  plano_destino text,
  fim_em timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_decisao text := lower(btrim(coalesce(p_decisao, '')));
  v_pedido public.pedidos_upgrade%rowtype;
  v_matricula public.matriculas%rowtype;
  v_atual record;
  v_destino_nivel integer;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode aprovar ou recusar upgrade.';
  end if;

  if v_decisao not in ('aprovar', 'recusar') then
    raise exception 'Decisão inválida: use aprovar ou recusar.';
  end if;

  select * into v_pedido
  from public.pedidos_upgrade
  where id = p_pedido_id
  for update;

  if not found then
    raise exception 'Pedido de upgrade não encontrado.';
  end if;

  if v_pedido.status <> 'pendente' then
    raise exception 'Este pedido já foi decidido: %.', v_pedido.status;
  end if;

  select * into v_matricula
  from public.matriculas
  where id = v_pedido.matricula_id
  for update;

  if v_decisao = 'recusar' then
    update public.pedidos_upgrade
    set status = 'recusado',
        decidido_por = auth.uid(),
        decidido_em = now(),
        pagamento_metodo = nullif(btrim(coalesce(p_pagamento_metodo, '')), ''),
        pagamento_referencia = nullif(btrim(coalesce(p_pagamento_referencia, '')), ''),
        observacoes_equipe = nullif(btrim(coalesce(p_observacoes, '')), '')
    where id = v_pedido.id
    returning * into v_pedido;

    insert into public.matriculas_eventos (matricula_id, ator_id, acao, dados)
    values (v_pedido.matricula_id, auth.uid(), 'upgrade_recusado',
            jsonb_build_object('pedido_id', v_pedido.id));

    return query select v_pedido.id, v_pedido.status, v_pedido.plano_destino, v_matricula.fim_em;
    return;
  end if;

  -- Aprovar = professora confirmou pagamento da diferença fora do app.
  select * into v_atual
  from public.matricula_vigente_upgrade(v_pedido.user_id);

  if not found or v_atual.matricula_id <> v_pedido.matricula_id then
    raise exception 'Matrícula do pedido não é mais a vigente. Confira o aluno antes de aprovar.';
  end if;

  select nivel into v_destino_nivel
  from public.planos
  where codigo = v_pedido.plano_destino and ativo = true;

  if v_destino_nivel is null or v_destino_nivel <= v_atual.plano_nivel then
    raise exception 'Aluno já está neste plano ou em plano superior. Não aprove upgrade duplicado.';
  end if;

  -- Mesma matrícula, mesmo aluno, mesmo início/fim. Só o plano muda.
  update public.matriculas
  set plano_codigo = v_pedido.plano_destino,
      observacoes = concat_ws(
        E'\n',
        nullif(btrim(coalesce(observacoes, '')), ''),
        format(
          'Upgrade aprovado em %s: %s -> %s (%s), diferença de %s centavos. Pedido %s.',
          to_char(now(), 'DD/MM/YYYY HH24:MI'),
          v_pedido.plano_origem,
          v_pedido.plano_destino,
          v_pedido.modalidade,
          v_pedido.diferenca_centavos,
          v_pedido.id
        )
      ),
      atualizado_em = now()
  where id = v_pedido.matricula_id
  returning * into v_matricula;

  update public.pedidos_upgrade
  set status = 'aprovado',
      decidido_por = auth.uid(),
      decidido_em = now(),
      aplicado_em = now(),
      pagamento_metodo = nullif(btrim(coalesce(p_pagamento_metodo, '')), ''),
      pagamento_referencia = nullif(btrim(coalesce(p_pagamento_referencia, '')), ''),
      observacoes_equipe = nullif(btrim(coalesce(p_observacoes, '')), '')
  where id = v_pedido.id
  returning * into v_pedido;

  update public.profiles set ativo = true where id = v_pedido.user_id;

  insert into public.matriculas_eventos (matricula_id, ator_id, acao, dados)
  values (
    v_pedido.matricula_id, auth.uid(), 'upgrade_aprovado',
    jsonb_build_object(
      'pedido_id', v_pedido.id,
      'plano_origem', v_pedido.plano_origem,
      'plano_destino', v_pedido.plano_destino,
      'modalidade', v_pedido.modalidade,
      'diferenca_centavos', v_pedido.diferenca_centavos,
      'pagamento_metodo', v_pedido.pagamento_metodo,
      'pagamento_referencia', v_pedido.pagamento_referencia,
      'fim_em_preservado', v_matricula.fim_em
    )
  );

  return query select v_pedido.id, v_pedido.status, v_pedido.plano_destino, v_matricula.fim_em;
end;
$$;

revoke all on function public.matricula_vigente_upgrade(uuid) from public, anon;
revoke all on function public.solicitar_upgrade(text, text, text) from public, anon;
revoke all on function public.meus_pedidos_upgrade() from public, anon;
revoke all on function public.cancelar_meu_upgrade(uuid) from public, anon;
revoke all on function public.pedidos_upgrade_equipe() from public, anon;
revoke all on function public.decidir_upgrade(uuid, text, text, text, text) from public, anon;

-- matricula_vigente_upgrade é interna das RPCs; não expor como leitura solta.
revoke all on function public.matricula_vigente_upgrade(uuid) from authenticated;
grant execute on function public.matricula_vigente_upgrade(uuid) to service_role;
grant execute on function public.solicitar_upgrade(text, text, text) to authenticated, service_role;
grant execute on function public.meus_pedidos_upgrade() to authenticated, service_role;
grant execute on function public.cancelar_meu_upgrade(uuid) to authenticated, service_role;
grant execute on function public.pedidos_upgrade_equipe() to authenticated, service_role;
grant execute on function public.decidir_upgrade(uuid, text, text, text, text) to authenticated, service_role;

commit;

-- Verificação somente-leitura depois de aplicar:
-- select codigo, preco_mensal_centavos, preco_ciclo_centavos
-- from public.planos order by nivel;
-- select proname, pg_get_function_identity_arguments(oid) as argumentos
-- from pg_proc
-- where pronamespace = 'public'::regnamespace
--   and proname in ('solicitar_upgrade','meus_pedidos_upgrade',
--                   'cancelar_meu_upgrade','pedidos_upgrade_equipe','decidir_upgrade')
-- order by proname;
-- select status, count(*) from public.pedidos_upgrade group by status order by status;
