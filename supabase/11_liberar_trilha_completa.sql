-- Questões IF — migration 11: liberar trilha completa em um fluxo só
-- ONDE RODAR: Supabase do projeto Questões IF > SQL Editor > New query,
-- fonte Database, somente depois de backup e aprovação da Yasmim.
-- ORDEM: backup -> esta migration 11 -> verificação somente-leitura 11 ->
-- testar preview /professor/trilha -> só então merge.
-- NÃO aplicar em produção sem aprovação explícita dela.
--
-- Problema corrigido: liberar plano, preencher instituto_alvo e liberar o
-- simulado inicial eram três passos separados. Aluno com plano ativo, sem
-- instituto_alvo e sem liberação do simulado parecia "liberado" para a
-- professora e continuava sem ver o simulado.
--
-- Esta migration é aditiva: não apaga nem reescreve os fluxos antigos
-- (liberar_matricula_manual, liberar_simulado_equipe, código de ativação,
-- upgrade). A RPC nova faz matrícula + instituto/campus/situação + simulado
-- inicial na mesma transação: ou confirma tudo, ou não grava nada.

begin;

-- Preflight: para com mensagem clara se o schema real divergir do esperado.
do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.planos') is null
     or to_regclass('public.matriculas') is null
     or to_regclass('public.simulados') is null
     or to_regclass('public.liberacoes_simulado') is null then
    raise exception 'Preflight 11: tabela esperada ausente (profiles/planos/matriculas/simulados/liberacoes_simulado). Rode o diagnóstico antes.';
  end if;

  if to_regprocedure('public.pode_gerenciar_acesso()') is null then
    raise exception 'Preflight 11: pode_gerenciar_acesso() ausente. A migration 01 precisa estar aplicada.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles'
      and column_name = 'instituto_alvo'
  ) then
    raise exception 'Preflight 11: profiles.instituto_alvo ausente. A migration 01 precisa estar aplicada.';
  end if;
end;
$$;

-- Campus e situação de prova passam a morar no perfil do aluno, para a
-- qualificação não depender de anotação fora do app.
alter table public.profiles
  add column if not exists campus_alvo text,
  add column if not exists situacao_prova text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_situacao_prova_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_situacao_prova_check
      check (situacao_prova is null
             or situacao_prova in ('com_prova', 'sem_prova', 'confirmar'));
  end if;
end;
$$;

-- Institutos/campi conhecidos sem prova (pesquisa de editais de 24/12/2026).
-- A lista é trava de segurança, não promessa comercial: se o edital mudar,
-- atualizar aqui e na tela juntos.
create or replace function public.instituto_sem_prova_conhecido(
  p_instituto text,
  p_campus text default null
)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when upper(btrim(coalesce(p_instituto, ''))) in (
      'IF BAIANO', 'IFBAIANO', 'IFSERTAOPE', 'IFSERTÃOPE', 'IFPB', 'IFPR',
      'IFB', 'IFPA', 'IFAM', 'IFRO', 'IFAC', 'IFAP'
    ) then true
    when upper(btrim(coalesce(p_instituto, ''))) = 'IFPE'
      and lower(btrim(coalesce(p_campus, ''))) in (
        'barreiros', 'belo jardim', 'vitória de santo antão',
        'vitoria de santo antao'
      ) then true
    else false
  end;
$$;

revoke all on function public.instituto_sem_prova_conhecido(text, text)
  from public, anon;
-- Helper interna da RPC: cliente não chama direto.
revoke all on function public.instituto_sem_prova_conhecido(text, text)
  from authenticated;
grant execute on function public.instituto_sem_prova_conhecido(text, text)
  to service_role;

create or replace function public.liberar_trilha_completa(
  p_user_id uuid,
  p_plano_codigo text,
  p_dias integer,
  p_instituto text,
  p_campus text default null,
  p_situacao_prova text default 'com_prova',
  p_simulado_id uuid default null,
  p_semana integer default null,
  p_publicar_simulado boolean default false,
  p_confirmar_situacao boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plano text := lower(btrim(coalesce(p_plano_codigo, '')));
  v_instituto text := upper(btrim(coalesce(p_instituto, '')));
  v_campus text := nullif(btrim(coalesce(p_campus, '')), '');
  v_situacao text := lower(btrim(coalesce(p_situacao_prova, '')));
  v_aluno public.profiles%rowtype;
  v_simulado public.simulados%rowtype;
  v_matricula_id uuid;
  v_matricula_reaproveitada boolean := false;
  v_plano_ativo text;
  v_inicio timestamptz := now();
  v_fim timestamptz;
  v_liberacao_id uuid;
  v_liberacao_expira timestamptz;
  v_simulado_publicado_agora boolean := false;
begin
  if not public.pode_gerenciar_acesso() then
    raise exception 'Somente a equipe pode liberar a trilha completa.';
  end if;

  if p_dias is null or p_dias < 1 or p_dias > 366 then
    raise exception 'Dias de acesso inválidos: informe entre 1 e 366.';
  end if;
  v_fim := v_inicio + make_interval(days => p_dias);

  if v_instituto = '' then
    raise exception 'Informe o instituto-alvo do aluno antes de liberar.';
  end if;

  if v_situacao not in ('com_prova', 'sem_prova', 'confirmar') then
    raise exception 'Situação de prova inválida: use com_prova, sem_prova ou confirmar.';
  end if;

  -- Trava instituto/campus sem prova: não vender simulado onde não há prova.
  if public.instituto_sem_prova_conhecido(v_instituto, v_campus)
     and v_situacao <> 'sem_prova' then
    raise exception 'Este instituto/campus seleciona sem prova. Marque a situação como "sem prova" e não libere simulado para ele.';
  end if;

  if v_situacao = 'sem_prova' and p_simulado_id is not null then
    raise exception 'Aluno sem prova não recebe simulado. Tire o simulado inicial ou corrija a situação de prova.';
  end if;

  if v_situacao = 'confirmar' and not coalesce(p_confirmar_situacao, false) then
    raise exception 'Situação de prova ainda a confirmar: confirme explicitamente antes de liberar simulado.';
  end if;

  -- Institutos fragmentados por campus na pesquisa de 24/12/2026: mesmo
  -- marcando "com prova", a professora confirma que conferiu o edital.
  if v_instituto in ('IFCE', 'IF GOIANO', 'IFNMG', 'IFRR', 'IFC')
     and v_situacao <> 'sem_prova'
     and not coalesce(p_confirmar_situacao, false) then
    raise exception 'Este instituto varia por campus: confirme explicitamente a situação de prova antes de liberar.';
  end if;

  if not exists (
    select 1 from public.planos
    where codigo = v_plano and ativo = true
  ) then
    raise exception 'Plano inválido ou inativo: %', p_plano_codigo;
  end if;

  -- Treino não tem recurso de simulado (meu_acesso/tem_recurso): liberar
  -- simulado para Treino criaria a mesma ilusão de acesso que esta rota mata.
  if v_plano = 'treino' and p_simulado_id is not null then
    raise exception 'Plano Treino não acessa simulado. Escolha Autônomo/Completo ou libere sem simulado inicial.';
  end if;

  if v_situacao = 'com_prova' and v_plano in ('autonomo', 'completo')
     and p_simulado_id is null then
    raise exception 'Escolha o simulado inicial/semana: plano com simulado não libera pela metade.';
  end if;

  -- Trava a linha do aluno: duas liberações simultâneas não duplicam.
  select * into v_aluno
  from public.profiles
  where id = p_user_id
  for update;

  if not found
     or coalesce(v_aluno.role, 'aluno') <> 'aluno'
     or coalesce(v_aluno.is_professor, false) = true then
    raise exception 'Aluno não encontrado em profiles.';
  end if;

  -- Simulado inicial: mesmo instituto, semana conferida, status tratável.
  if p_simulado_id is not null then
    select * into v_simulado
    from public.simulados
    where id = p_simulado_id
    for update;

    if not found then
      raise exception 'Simulado inicial não encontrado.';
    end if;

    if upper(btrim(v_simulado.instituto)) <> v_instituto then
      raise exception 'Simulado é de %, mas o instituto-alvo informado é %. Corrija um dos dois.',
        v_simulado.instituto, v_instituto;
    end if;

    if p_semana is not null and v_simulado.semana is distinct from p_semana then
      raise exception 'Semana informada (%) não bate com a semana do simulado (%).',
        p_semana, v_simulado.semana;
    end if;

    if v_simulado.status = 'aguardando_prova' then
      raise exception 'Este simulado aguarda caderno/gabarito oficial e não pode ser liberado ainda.';
    end if;

    if v_simulado.status = 'arquivado' then
      raise exception 'Este simulado está arquivado. Escolha outro simulado inicial.';
    end if;

    if v_simulado.status = 'rascunho' then
      if not coalesce(p_publicar_simulado, false) then
        raise exception 'Simulado ainda em rascunho: marque "publicar simulado inicial" ou publique antes na tela de simulados.';
      end if;
      update public.simulados
      set status = 'publicado', atualizado_em = now()
      where id = v_simulado.id;
      v_simulado.status := 'publicado';
      v_simulado_publicado_agora := true;
    end if;
  end if;

  -- Matrícula: reaproveita a ativa vigente do mesmo plano; outro plano ativo
  -- não duplica nem faz downgrade silencioso — upgrade tem fluxo próprio.
  select m.id, m.plano_codigo
    into v_matricula_id, v_plano_ativo
  from public.matriculas m
  join public.planos p on p.codigo = m.plano_codigo
  where m.user_id = p_user_id
    and m.status = 'ativa'
    and m.inicio_em <= now()
    and m.fim_em > now()
  order by p.nivel desc, m.fim_em desc
  limit 1
  for update of m;

  if v_matricula_id is not null and v_plano_ativo <> v_plano then
    raise exception 'Aluno já tem plano % ativo. Não duplique matrícula: use o fluxo de upgrade ou aguarde o fim do plano atual.',
      v_plano_ativo;
  end if;

  if v_matricula_id is not null then
    v_matricula_reaproveitada := true;
    update public.matriculas
    set inicio_em = least(inicio_em, v_inicio),
        fim_em = greatest(fim_em, v_fim),
        observacoes = 'Trilha completa liberada pela professora.',
        atualizado_em = now()
    where id = v_matricula_id
    returning fim_em into v_fim;
  else
    insert into public.matriculas (
      user_id, plano_codigo, status, inicio_em, fim_em, origem,
      observacoes, criado_por
    )
    values (
      p_user_id, v_plano, 'ativa', v_inicio, v_fim, 'manual',
      'Trilha completa liberada pela professora.', auth.uid()
    )
    returning id into v_matricula_id;
  end if;

  -- Instituto/campus/situação no mesmo ato da matrícula.
  update public.profiles
  set instituto_alvo = v_instituto,
      campus_alvo = v_campus,
      situacao_prova = v_situacao,
      ativo = true
  where id = p_user_id;

  -- Liberação do simulado inicial: upsert pelo índice único aluno+simulado,
  -- estendendo a janela sem encurtar uma liberação maior já existente.
  if p_simulado_id is not null then
    v_liberacao_expira := v_fim;
    insert into public.liberacoes_simulado
      (simulado_id, escopo, user_id, expira_em, criado_por)
    values (p_simulado_id, 'aluno', p_user_id, v_liberacao_expira, auth.uid())
    on conflict (simulado_id, user_id) where escopo = 'aluno'
    do update set
      liberado_em = now(),
      expira_em = case
        when public.liberacoes_simulado.expira_em is null then null
        else greatest(public.liberacoes_simulado.expira_em, excluded.expira_em)
      end
    returning id, expira_em into v_liberacao_id, v_liberacao_expira;
  end if;

  -- Pós-condição dentro da transação: se qualquer peça faltar, rollback de tudo.
  if not exists (
    select 1 from public.matriculas m
    where m.id = v_matricula_id
      and m.user_id = p_user_id
      and m.plano_codigo = v_plano
      and m.status = 'ativa'
      and m.inicio_em <= now()
      and m.fim_em > now()
  ) then
    raise exception 'Confirmação falhou: matrícula ativa não encontrada após liberar.';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id
      and upper(btrim(coalesce(p.instituto_alvo, ''))) = v_instituto
      and p.situacao_prova = v_situacao
  ) then
    raise exception 'Confirmação falhou: instituto/situação não gravados no perfil.';
  end if;

  if p_simulado_id is not null and not exists (
    select 1 from public.liberacoes_simulado l
    join public.simulados s on s.id = l.simulado_id
    where l.id = v_liberacao_id
      and l.escopo = 'aluno'
      and l.user_id = p_user_id
      and s.status = 'publicado'
      and (l.expira_em is null or l.expira_em > now())
  ) then
    raise exception 'Confirmação falhou: liberação do simulado inicial não encontrada.';
  end if;

  return jsonb_build_object(
    'ok', true,
    'aluno_id', p_user_id,
    'aluno_nome', v_aluno.nome,
    'aluno_email', v_aluno.email,
    'matricula_id', v_matricula_id,
    'matricula_reaproveitada', v_matricula_reaproveitada,
    'plano_codigo', v_plano,
    'inicio_em', v_inicio,
    'fim_em', v_fim,
    'instituto_alvo', v_instituto,
    'campus_alvo', v_campus,
    'situacao_prova', v_situacao,
    'simulado_id', p_simulado_id,
    'simulado_titulo', v_simulado.titulo,
    'simulado_semana', v_simulado.semana,
    'simulado_status', v_simulado.status,
    'simulado_publicado_agora', v_simulado_publicado_agora,
    'liberacao_id', v_liberacao_id,
    'liberacao_expira_em', v_liberacao_expira,
    'checklist', jsonb_build_object(
      'matricula_ativa', true,
      'instituto_gravado', true,
      'situacao_gravada', true,
      'simulado_liberado', p_simulado_id is not null,
      'sem_simulado_por_situacao_ou_plano', p_simulado_id is null
    )
  );
end;
$$;

revoke all on function public.liberar_trilha_completa(
  uuid, text, integer, text, text, text, uuid, integer, boolean, boolean
) from public, anon;
grant execute on function public.liberar_trilha_completa(
  uuid, text, integer, text, text, text, uuid, integer, boolean, boolean
) to authenticated, service_role;

commit;
