-- ============================================================================
-- Questões IF — migration 06: chave estável, simulados, liberações e
-- tentativas separadas (simulado/reteste sem sobrescrever a tentativa original)
-- ----------------------------------------------------------------------------
-- ORDEM DE USO (não pular etapas):
--   1. Rodar 00-diagnostico-somente-leitura.sql e conferir o resultado.
--   2. Backup/export do Supabase.
--   3. Rodar ESTE arquivo inteiro no Supabase > SQL Editor > New query.
--      É rerunnable: rodar de novo não duplica nem apaga dados.
--   4. Rodar 07-verificacao.sql e conferir os números.
--   5. Só depois importar questões (importar_questoes.py gera o SQL; revisar
--      o arquivo gerado antes de colar no SQL Editor).
--
-- O QUE ELA NÃO FAZ (de propósito — melhoria, não pioria):
--   - Não altera policies/RPCs existentes de questoes/respostas_aluno.
--     Responder, explicação, lista/filtro, PDF e acesso por plano seguem
--     exatamente como estão hoje.
--   - Não apaga nem reescreve respostas_aluno (continua sendo o "último
--     estado" do treino). Tentativas novas vivem em tabelas novas.
--   - Não libera nenhum simulado sozinha: sem linha em liberacoes_simulado,
--     aluno não vê simulado nenhum. Professora libera explicitamente.
--
-- DIRETRIZES APROVADAS POR YASMIM EM 25/12/2026:
--   - Questão anulada permanece no simulado, na posição original, com
--     identificação discreta “Questão anulada”; pontua=false, sem contar
--     erro, nota ou estatística por assunto.
--   - Charge/gráfico/imagem é o elemento principal; descricao_visual fica
--     preservada e oculta atrás de “Ver descrição”, com ampliar imagem.
--     Texto de apoio original da prova continua visível.
--
-- REGRA DE INSTITUTO: aluno só vê simulado do instituto_alvo dele
-- (IFTM -> IFTM, IFBA -> IFBA, IFPE -> IFPE), mesmo com liberação por
-- turma/aluno. instituto_alvo vazio bloqueia qualquer liberação real;
-- diagnóstico de 25/12/2026 encontrou 2 alunos + 1 professor sem alvo.
--
-- RECONCILIAÇÃO COM O DIAGNÓSTICO REAL DE 25/12/2026:
--   - questoes.correta era NOT NULL: passa a aceitar NULL somente com
--     anulada=true (sem placeholder 'ANULADA'); não anulada continua
--     exigindo gabarito A-E. Listagem/resposta do treino já filtram
--     anulada=false; PDF da equipe parte dessa listagem.
--   - numero_na_prova das 162 questões atuais está todo NULL: nenhum
--     backfill de chave é inventado e nenhuma questão atual é apagada.
--   - A policy restritiva "Ocultar questões anuladas" passa a abrir só
--     para eh_equipe(); aluno continua sem select direto em questoes e
--     o treino continua filtrando anulada=false nas RPCs existentes.
--   - provas/prova_questoes antigas não são reutilizadas para simulado.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Preflight: parar com mensagem clara se o banco real divergir do esperado.
-- ----------------------------------------------------------------------------
do $$
declare
  v_faltando text;
begin
  if to_regprocedure('public.tem_recurso(text)') is null
     or to_regprocedure('public.eh_equipe()') is null then
    raise exception 'Preflight: rode as migrations 01-05 antes da 06 (tem_recurso/eh_equipe ausentes).';
  end if;

  select string_agg(obrigatoria.tabela || '.' || obrigatoria.coluna, ', ')
    into v_faltando
  from (values
    ('questoes', 'instituto'), ('questoes', 'ano'), ('questoes', 'numero_na_prova'),
    ('questoes', 'anulada'), ('questoes', 'correta'),
    ('profiles', 'instituto_alvo'), ('profiles', 'role')
  ) as obrigatoria(tabela, coluna)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = obrigatoria.tabela
      and c.column_name = obrigatoria.coluna
  );

  if v_faltando is not null then
    raise exception 'Preflight: colunas esperadas ausentes no banco real: %. Rode o diagnóstico 00 e revise antes de aplicar.', v_faltando;
  end if;

  if exists (
    select 1 from public.questoes q
    where q.anulada is false
      and upper(substring(btrim(coalesce(q.correta, '')) from '^[A-Ea-e]')) is null
  ) then
    raise exception 'Preflight: há questão não anulada sem gabarito A-E. Corrija antes da migration 06.';
  end if;
end
$$;

-- questoes.id: diagnóstico não mostra column_default (identity também não
-- mostra). Só cria sequence/default se não houver identity nem sequence.
do $$
declare
  v_max bigint;
begin
  if pg_get_serial_sequence('public.questoes', 'id') is null
     and not exists (
       select 1 from pg_attribute a
       where a.attrelid = 'public.questoes'::regclass
         and a.attname = 'id' and a.attidentity <> ''
     )
     and not exists (
       select 1 from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'questoes'
         and c.column_name = 'id' and c.column_default is not null
     ) then
    create sequence if not exists public.questoes_id_seq;
    alter sequence public.questoes_id_seq owned by public.questoes.id;
    alter table public.questoes
      alter column id set default nextval('public.questoes_id_seq');
    select coalesce(max(id), 0) into v_max from public.questoes;
    perform setval('public.questoes_id_seq', greatest(v_max, 1), v_max > 0);
  end if;
end
$$;

-- correta NULL somente em anulada; gabarito original de anulada antiga é
-- preservado quando já existe, mas importação nova grava NULL.
alter table public.questoes alter column correta drop not null;
alter table public.questoes drop constraint if exists questoes_correta_anulada_check;
alter table public.questoes
  add constraint questoes_correta_anulada_check check (
    anulada is true
    or upper(substring(btrim(coalesce(correta, '')) from '^[A-Ea-e]')) is not null
  );

-- Equipe precisa enxergar anulada para gerenciar; aluno não ganha select
-- direto (permissive atual é só eh_equipe) e RPCs de treino filtram anulada.
drop policy if exists "Ocultar questões anuladas" on public.questoes;
create policy "Ocultar questões anuladas"
on public.questoes as restrictive for select to public
using (not anulada or public.eh_equipe());

-- ----------------------------------------------------------------------------
-- 1. questoes: chave estável + metadados da extração (só adiciona coluna)
--    chave_estavel ex.: 'IFBA-2026-Q01', 'IFPE-2027.1-Q01'
--    prova_codigo guarda o semestre do IFPE ('2027.1'); ano continua int.
-- ----------------------------------------------------------------------------
alter table public.questoes
  add column if not exists chave_estavel text,
  add column if not exists prova_codigo text,
  add column if not exists periodo text,
  add column if not exists texto_apoio text,
  add column if not exists descricao_visual text,
  add column if not exists assunto_familia text,
  add column if not exists fonte_oficial text,
  add column if not exists arquivo_visual text,
  add column if not exists pagina_pdf integer;

create unique index if not exists questoes_chave_estavel_uidx
  on public.questoes (chave_estavel)
  where chave_estavel is not null;

create index if not exists questoes_instituto_prova_numero_idx
  on public.questoes (instituto, prova_codigo, numero_na_prova);

-- Backfill conservador: só onde (instituto, ano, numero) é único na tabela.
-- Duplicatas (ex.: dois semestres do mesmo ano) ficam sem chave e aparecem
-- na verificação 07 para decisão manual — nunca chutar qual é qual.
update public.questoes q
set prova_codigo = coalesce(q.prova_codigo, q.ano::text),
    chave_estavel = upper(btrim(q.instituto)) || '-' || q.ano::text
                    || '-Q' || lpad(q.numero_na_prova::text, 2, '0')
where q.chave_estavel is null
  and q.numero_na_prova is not null
  and not exists (
    select 1 from public.questoes outra
    where outra.id <> q.id
      and upper(btrim(outra.instituto)) = upper(btrim(q.instituto))
      and outra.ano = q.ano
      and outra.numero_na_prova = q.numero_na_prova
  );

-- ----------------------------------------------------------------------------
-- 2. Turmas (agrupamento opcional para liberar simulado de uma vez)
-- ----------------------------------------------------------------------------
create table if not exists public.turmas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  instituto text,
  ativa boolean not null default true,
  criada_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now()
);

create table if not exists public.turma_alunos (
  turma_id uuid not null references public.turmas(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (turma_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 3. Simulados e questões do simulado (ordem original da prova)
--    tipo: original = prova oficial; adaptado = montado pela professora;
--          reteste  = reaplicação vinculada ao simulado de origem.
-- ----------------------------------------------------------------------------
create table if not exists public.simulados (
  id uuid primary key default gen_random_uuid(),
  codigo_estavel text,
  instituto text not null,
  prova_codigo text not null,
  ano integer not null,
  titulo text not null,
  semana integer check (semana is null or semana between 1 and 52),
  formato text,
  tempo_minutos integer check (tempo_minutos is null or tempo_minutos > 0),
  tipo text not null default 'original'
    check (tipo in ('diagnostico', 'treino', 'original', 'adaptado', 'reteste')),
  simulado_origem_id uuid references public.simulados(id) on delete set null,
  status text not null default 'rascunho'
    check (status in ('rascunho', 'publicado', 'arquivado', 'aguardando_prova')),
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (tipo <> 'reteste' or simulado_origem_id is not null)
);

alter table public.simulados
  add column if not exists codigo_estavel text,
  add column if not exists formato text,
  add column if not exists tempo_minutos integer;
create unique index if not exists simulados_codigo_estavel_uidx
  on public.simulados (codigo_estavel) where codigo_estavel is not null;
-- Um simulado-base por instituto/prova; reteste reaplica o mesmo código de prova.
create unique index if not exists simulados_original_uidx
  on public.simulados (upper(btrim(instituto)), prova_codigo)
  where tipo in ('diagnostico', 'treino', 'original');

create table if not exists public.simulado_questoes (
  simulado_id uuid not null references public.simulados(id) on delete cascade,
  questao_id bigint not null references public.questoes(id) on delete cascade,
  numero integer not null check (numero >= 1),
  -- Anulada fica na posição original com pontua=false: não conta erro,
  -- nota nem estatística por assunto.
  pontua boolean not null default true,
  primary key (simulado_id, numero),
  unique (simulado_id, questao_id)
);

-- Se a tabela já existir de uma rodada anterior desta migration:
alter table public.simulado_questoes
  add column if not exists pontua boolean not null default true;

update public.simulado_questoes sq
set pontua = false
from public.questoes q
where q.id = sq.questao_id
  and q.anulada is true
  and sq.pontua is true;

-- ----------------------------------------------------------------------------
-- 4. Liberações: professora libera por instituto, turma ou aluno.
--    Exatamente um alvo, conforme o escopo.
-- ----------------------------------------------------------------------------
create table if not exists public.liberacoes_simulado (
  id uuid primary key default gen_random_uuid(),
  simulado_id uuid not null references public.simulados(id) on delete cascade,
  escopo text not null check (escopo in ('instituto', 'turma', 'aluno')),
  instituto text,
  turma_id uuid references public.turmas(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  liberado_em timestamptz not null default now(),
  expira_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  check (expira_em is null or expira_em > liberado_em),
  check (
    (escopo = 'instituto' and instituto is not null and turma_id is null and user_id is null)
    or (escopo = 'turma' and turma_id is not null and instituto is null and user_id is null)
    or (escopo = 'aluno' and user_id is not null and instituto is null and turma_id is null)
  )
);

create unique index if not exists liberacoes_instituto_uidx
  on public.liberacoes_simulado (simulado_id, upper(btrim(instituto)))
  where escopo = 'instituto';
create unique index if not exists liberacoes_turma_uidx
  on public.liberacoes_simulado (simulado_id, turma_id)
  where escopo = 'turma';
create unique index if not exists liberacoes_aluno_uidx
  on public.liberacoes_simulado (simulado_id, user_id)
  where escopo = 'aluno';

-- ----------------------------------------------------------------------------
-- 5. Tentativas separadas: cada simulado/reteste é uma tentativa própria.
--    tentativa_origem_id vincula o reteste à tentativa original do aluno.
--    respostas_aluno NÃO é tocada (treino atual continua igual).
-- ----------------------------------------------------------------------------
create table if not exists public.tentativas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  simulado_id uuid references public.simulados(id) on delete set null,
  tipo text not null check (tipo in ('treino', 'simulado', 'reteste')),
  tentativa_origem_id uuid references public.tentativas(id) on delete set null,
  status text not null default 'aberta'
    check (status in ('aberta', 'entregue', 'cancelada')),
  iniciada_em timestamptz not null default now(),
  entregue_em timestamptz,
  check (tipo = 'treino' or simulado_id is not null),
  check (tipo <> 'reteste' or tentativa_origem_id is not null),
  check (status <> 'entregue' or entregue_em is not null)
);

create index if not exists tentativas_user_simulado_idx
  on public.tentativas (user_id, simulado_id, iniciada_em desc);

create table if not exists public.tentativa_respostas (
  tentativa_id uuid not null references public.tentativas(id) on delete cascade,
  questao_id bigint not null references public.questoes(id) on delete cascade,
  resposta text not null check (resposta in ('A', 'B', 'C', 'D', 'E')),
  -- null somente em questão anulada/não pontuável: resposta pode ser
  -- registrada para preservar a experiência, sem virar acerto nem erro.
  acertou boolean,
  respondida_em timestamptz not null default now(),
  primary key (tentativa_id, questao_id)
);

-- Se a tabela já existir de uma rodada anterior desta migration:
alter table public.tentativa_respostas
  alter column acertou drop not null;

-- ----------------------------------------------------------------------------
-- 6. Regra de visibilidade do simulado (security definer: restate o filtro,
--    porque definer ignora RLS).
-- ----------------------------------------------------------------------------
create or replace function public.pode_ver_simulado(p_simulado_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.eh_equipe()
    or (
      public.tem_recurso('simulado')
      and exists (
        select 1
        from public.simulados s
        join public.profiles p on p.id = auth.uid()
        where s.id = p_simulado_id
          and s.status = 'publicado'
          -- Regra dura: sem instituto_alvo preenchido e igual, não libera
          -- nem por turma/aluno.
          and nullif(btrim(coalesce(p.instituto_alvo, '')), '') is not null
          and upper(btrim(p.instituto_alvo)) = upper(btrim(s.instituto))
          and exists (
            select 1
            from public.liberacoes_simulado l
            where l.simulado_id = s.id
              and l.liberado_em <= now()
              and (l.expira_em is null or l.expira_em > now())
              and (
                (l.escopo = 'aluno' and l.user_id = auth.uid())
                or (l.escopo = 'turma' and exists (
                      select 1 from public.turma_alunos ta
                      where ta.turma_id = l.turma_id and ta.user_id = auth.uid()))
                or (l.escopo = 'instituto'
                    and p.instituto_alvo is not null
                    and upper(btrim(l.instituto)) = upper(btrim(s.instituto))
                    and upper(btrim(p.instituto_alvo)) = upper(btrim(s.instituto)))
              )
          )
      )
    );
$$;

-- ----------------------------------------------------------------------------
-- 7. RPCs do aluno (sem gabarito antes da entrega) e da professora.
--    Nomes de saída não colidem com colunas (lição da migration 05):
--    retorno jsonb ou colunas prefixadas.
-- ----------------------------------------------------------------------------
create or replace function public.meus_simulados_liberados()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(item order by item->>'instituto', coalesce((item->>'semana')::integer, 999), item->>'prova_codigo'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'simulado_id', s.id,
      'instituto', s.instituto,
      'prova_codigo', s.prova_codigo,
      'ano', s.ano,
      'titulo', s.titulo,
      'semana', s.semana,
      'tipo', s.tipo,
      'status', s.status,
      'formato', s.formato,
      'tempo_minutos', s.tempo_minutos,
      'tentativa_origem_id', (
        select t.id from public.tentativas t
        where t.user_id = auth.uid() and t.status = 'entregue'
          and (t.simulado_id = s.id or t.simulado_id = s.simulado_origem_id)
        order by t.entregue_em desc nulls last limit 1
      ),
      'total_questoes', (select count(*) from public.simulado_questoes sq
                          where sq.simulado_id = s.id),
      'total_pontuaveis', (select count(*) from public.simulado_questoes sq
                            where sq.simulado_id = s.id and sq.pontua),
      'total_anuladas', (select count(*) from public.simulado_questoes sq
                          where sq.simulado_id = s.id and not sq.pontua)
    ) as item
    from public.simulados s
    where public.pode_ver_simulado(s.id)
  ) liberados;
$$;

create or replace function public.questoes_do_simulado(p_simulado_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_resultado jsonb;
begin
  if not public.pode_ver_simulado(p_simulado_id) then
    raise exception 'Simulado não liberado para você.';
  end if;

  select coalesce(jsonb_agg(item order by (item->>'numero')::integer), '[]'::jsonb)
    into v_resultado
  from (
    select jsonb_build_object(
      'numero', sq.numero,
      'questao_id', q.id,
      'instituto', q.instituto,
      'ano', q.ano,
      'disciplina', q.disciplina,
      'assunto', q.assunto,
      'enunciado', q.enunciado,
      'texto_apoio', q.texto_apoio,
      -- UI: imagem principal + ampliar; descricao_visual só atrás de
      -- “Ver descrição”, nunca exibida automaticamente.
      'descricao_visual', q.descricao_visual,
      'opcoes', q.opcoes,
      'imagem_url', q.imagem_url,
      'imagens_urls', q.imagens_urls,
      'imagem_pendente', q.arquivo_visual is not null
        and q.imagem_url is null
        and coalesce(cardinality(q.imagens_urls), 0) = 0,
      'anulada', q.anulada,
      'pontua', sq.pontua and not q.anulada,
      'rotulo', case when q.anulada then 'Questão anulada' end
    ) as item
    from public.simulado_questoes sq
    join public.questoes q on q.id = sq.questao_id
    where sq.simulado_id = p_simulado_id
  ) itens;

  return v_resultado;
end
$$;

create or replace function public.iniciar_tentativa(
  p_simulado_id uuid,
  p_tipo text default 'simulado',
  p_tentativa_origem_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_tipo text := lower(btrim(coalesce(p_tipo, 'simulado')));
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'Faça login para iniciar o simulado.';
  end if;
  if v_tipo not in ('simulado', 'reteste') then
    raise exception 'Tipo de tentativa inválido: %', p_tipo;
  end if;
  if not public.pode_ver_simulado(p_simulado_id) then
    raise exception 'Simulado não liberado para você.';
  end if;

  if v_tipo = 'reteste' then
    -- Reteste precisa apontar para a tentativa original entregue do próprio
    -- aluno, do mesmo simulado ou do simulado de origem deste reteste.
    if not exists (
      select 1
      from public.tentativas t
      join public.simulados s on s.id = p_simulado_id
      where t.id = p_tentativa_origem_id
        and t.user_id = v_user_id
        and t.status = 'entregue'
        and (t.simulado_id = p_simulado_id or t.simulado_id = s.simulado_origem_id)
    ) then
      raise exception 'Reteste exige a tentativa original entregue deste simulado.';
    end if;
  end if;

  insert into public.tentativas (user_id, simulado_id, tipo, tentativa_origem_id)
  values (v_user_id, p_simulado_id, v_tipo,
          case when v_tipo = 'reteste' then p_tentativa_origem_id end)
  returning id into v_id;

  return jsonb_build_object('tentativa_id', v_id, 'tipo', v_tipo, 'status', 'aberta');
end
$$;

-- Registra sem revelar gabarito (simulado não corrige na hora, como o treino).
create or replace function public.responder_tentativa(
  p_tentativa_id uuid,
  p_questao_id bigint,
  p_resposta text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_resposta text := upper(btrim(coalesce(p_resposta, '')));
  v_correta text;
  v_anulada boolean;
  v_pontua boolean;
begin
  if v_resposta not in ('A', 'B', 'C', 'D', 'E') then
    raise exception 'Resposta inválida.';
  end if;

  if not exists (
    select 1
    from public.tentativas t
    join public.simulado_questoes sq
      on sq.simulado_id = t.simulado_id and sq.questao_id = p_questao_id
    where t.id = p_tentativa_id
      and t.user_id = auth.uid()
      and t.status = 'aberta'
  ) then
    raise exception 'Tentativa aberta não encontrada ou questão fora deste simulado.';
  end if;

  select upper(substring(btrim(q.correta) from '^[A-Ea-e]')),
         q.anulada,
         sq.pontua and not q.anulada
    into v_correta, v_anulada, v_pontua
  from public.tentativas t
  join public.simulado_questoes sq
    on sq.simulado_id = t.simulado_id and sq.questao_id = p_questao_id
  join public.questoes q on q.id = sq.questao_id
  where t.id = p_tentativa_id;

  if not found then
    raise exception 'Questão não encontrada neste simulado.';
  end if;
  if v_pontua and v_correta is null then
    raise exception 'Questão pontuável sem gabarito válido.';
  end if;

  insert into public.tentativa_respostas (tentativa_id, questao_id, resposta, acertou)
  values (
    p_tentativa_id,
    p_questao_id,
    v_resposta,
    case when v_pontua then v_resposta = v_correta else null end
  )
  on conflict (tentativa_id, questao_id) do update
  set resposta = excluded.resposta,
      acertou = excluded.acertou,
      respondida_em = now();

  return jsonb_build_object(
    'registrado', true,
    'questao_id', p_questao_id,
    'anulada', v_anulada,
    'pontua', v_pontua
  );
end
$$;

-- Entrega fecha a tentativa e só então devolve nota + gabarito por questão.
create or replace function public.entregar_tentativa(p_tentativa_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_resultado jsonb;
begin
  update public.tentativas t
  set status = 'entregue', entregue_em = now()
  where t.id = p_tentativa_id
    and t.user_id = auth.uid()
    and t.status = 'aberta';

  if not found and not exists (
    select 1 from public.tentativas t
    where t.id = p_tentativa_id and t.user_id = auth.uid()
      and t.status = 'entregue'
  ) then
    raise exception 'Tentativa não encontrada.';
  end if;

  select jsonb_build_object(
    'tentativa_id', p_tentativa_id,
    -- total = denominador da nota (só pontuáveis). Anulada aparece nos
    -- detalhes na posição original, fora de nota/erro/estatística.
    'total', count(*) filter (where sq.pontua and not q.anulada),
    'total_exibidas', count(sq.questao_id),
    'total_anuladas', count(*) filter (where q.anulada or not sq.pontua),
    'respondidas', count(tr.questao_id) filter (where sq.pontua and not q.anulada),
    'acertos', count(*) filter (where sq.pontua and not q.anulada and tr.acertou),
    'erros', count(*) filter (
      where sq.pontua and not q.anulada and tr.questao_id is not null
        and tr.acertou is false
    ),
    'detalhes', coalesce(jsonb_agg(
      jsonb_build_object(
        'numero', sq.numero,
        'questao_id', sq.questao_id,
        'resposta', tr.resposta,
        'correta', case
          when q.anulada or not sq.pontua then null
          else upper(substring(btrim(q.correta) from '^[A-Ea-e]'))
        end,
        'acertou', case
          when q.anulada or not sq.pontua then null
          else coalesce(tr.acertou, false)
        end,
        'anulada', q.anulada,
        'pontua', sq.pontua and not q.anulada,
        'rotulo', case when q.anulada then 'Questão anulada' end,
        'disciplina', q.disciplina,
        'assunto', q.assunto
      ) order by sq.numero
    ), '[]'::jsonb)
  )
  into v_resultado
  from public.tentativas t
  join public.simulado_questoes sq on sq.simulado_id = t.simulado_id
  join public.questoes q on q.id = sq.questao_id
  left join public.tentativa_respostas tr
    on tr.tentativa_id = t.id and tr.questao_id = sq.questao_id
  where t.id = p_tentativa_id;

  return v_resultado;
end
$$;

-- Professora: liberar (rerunnable — liberar de novo atualiza a janela).
create or replace function public.liberar_simulado_equipe(
  p_simulado_id uuid,
  p_escopo text,
  p_instituto text default null,
  p_turma_id uuid default null,
  p_user_id uuid default null,
  p_expira_em timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_escopo text := lower(btrim(coalesce(p_escopo, '')));
  v_id uuid;
begin
  if not public.eh_equipe() then
    raise exception 'Somente a equipe pode liberar simulado.';
  end if;
  if not exists (
    select 1 from public.simulados s
    where s.id = p_simulado_id and s.status = 'publicado'
  ) then
    raise exception 'Publique o simulado antes de liberar.';
  end if;

  if v_escopo = 'instituto' and not exists (
    select 1 from public.simulados s where s.id = p_simulado_id
      and upper(btrim(s.instituto)) = upper(btrim(coalesce(p_instituto, '')))
  ) then
    raise exception 'Instituto da liberação precisa ser o instituto do simulado.';
  end if;
  if v_escopo = 'aluno' and not exists (
    select 1 from public.simulados s
    join public.profiles p on p.id = p_user_id
    where s.id = p_simulado_id
      and nullif(btrim(coalesce(p.instituto_alvo, '')), '') is not null
      and upper(btrim(p.instituto_alvo)) = upper(btrim(s.instituto))
  ) then
    raise exception 'Aluno sem instituto_alvo igual ao do simulado.';
  end if;
  if v_escopo = 'turma' and not exists (
    select 1 from public.simulados s
    join public.turmas t on t.id = p_turma_id
    where s.id = p_simulado_id
      and (t.instituto is null or upper(btrim(t.instituto)) = upper(btrim(s.instituto)))
  ) then
    raise exception 'Turma de outro instituto.';
  end if;

  if v_escopo = 'instituto' then
    insert into public.liberacoes_simulado
      (simulado_id, escopo, instituto, expira_em, criado_por)
    values (p_simulado_id, 'instituto', upper(btrim(p_instituto)), p_expira_em, auth.uid())
    on conflict (simulado_id, upper(btrim(instituto))) where escopo = 'instituto'
    do update set liberado_em = now(), expira_em = excluded.expira_em
    returning id into v_id;
  elsif v_escopo = 'turma' then
    insert into public.liberacoes_simulado
      (simulado_id, escopo, turma_id, expira_em, criado_por)
    values (p_simulado_id, 'turma', p_turma_id, p_expira_em, auth.uid())
    on conflict (simulado_id, turma_id) where escopo = 'turma'
    do update set liberado_em = now(), expira_em = excluded.expira_em
    returning id into v_id;
  elsif v_escopo = 'aluno' then
    insert into public.liberacoes_simulado
      (simulado_id, escopo, user_id, expira_em, criado_por)
    values (p_simulado_id, 'aluno', p_user_id, p_expira_em, auth.uid())
    on conflict (simulado_id, user_id) where escopo = 'aluno'
    do update set liberado_em = now(), expira_em = excluded.expira_em
    returning id into v_id;
  else
    raise exception 'Escopo inválido: % (use instituto, turma ou aluno)', p_escopo;
  end if;

  return jsonb_build_object('liberacao_id', v_id, 'escopo', v_escopo);
end
$$;

-- ----------------------------------------------------------------------------
-- 8. RLS das tabelas novas: equipe gerencia; aluno lê só o liberado/próprio.
--    Escrita do aluno é só via RPC (sem insert direto).
-- ----------------------------------------------------------------------------
alter table public.turmas enable row level security;
alter table public.turma_alunos enable row level security;
alter table public.simulados enable row level security;
alter table public.simulado_questoes enable row level security;
alter table public.liberacoes_simulado enable row level security;
alter table public.tentativas enable row level security;
alter table public.tentativa_respostas enable row level security;

drop policy if exists turmas_equipe on public.turmas;
create policy turmas_equipe on public.turmas
  for all to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists turma_alunos_equipe on public.turma_alunos;
create policy turma_alunos_equipe on public.turma_alunos
  for all to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists simulados_select_liberado_ou_equipe on public.simulados;
create policy simulados_select_liberado_ou_equipe on public.simulados
  for select to authenticated
  using (public.pode_ver_simulado(id));

drop policy if exists simulados_insert_equipe on public.simulados;
create policy simulados_insert_equipe on public.simulados
  for insert to authenticated with check (public.eh_equipe());

drop policy if exists simulados_update_equipe on public.simulados;
create policy simulados_update_equipe on public.simulados
  for update to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists simulados_delete_equipe on public.simulados;
create policy simulados_delete_equipe on public.simulados
  for delete to authenticated using (public.eh_equipe());

drop policy if exists simulado_questoes_select_liberado_ou_equipe on public.simulado_questoes;
create policy simulado_questoes_select_liberado_ou_equipe on public.simulado_questoes
  for select to authenticated
  using (public.pode_ver_simulado(simulado_id));

drop policy if exists simulado_questoes_insert_equipe on public.simulado_questoes;
create policy simulado_questoes_insert_equipe on public.simulado_questoes
  for insert to authenticated with check (public.eh_equipe());

drop policy if exists simulado_questoes_update_equipe on public.simulado_questoes;
create policy simulado_questoes_update_equipe on public.simulado_questoes
  for update to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists simulado_questoes_delete_equipe on public.simulado_questoes;
create policy simulado_questoes_delete_equipe on public.simulado_questoes
  for delete to authenticated using (public.eh_equipe());

drop policy if exists liberacoes_equipe on public.liberacoes_simulado;
create policy liberacoes_equipe on public.liberacoes_simulado
  for all to authenticated
  using (public.eh_equipe()) with check (public.eh_equipe());

drop policy if exists tentativas_select_propria_ou_equipe on public.tentativas;
create policy tentativas_select_propria_ou_equipe on public.tentativas
  for select to authenticated
  using (user_id = auth.uid() or public.eh_equipe());

drop policy if exists tentativa_respostas_select_propria_ou_equipe on public.tentativa_respostas;
create policy tentativa_respostas_select_propria_ou_equipe on public.tentativa_respostas
  for select to authenticated
  using (
    public.eh_equipe()
    or exists (select 1 from public.tentativas t
               where t.id = tentativa_id and t.user_id = auth.uid())
  );

revoke all on public.turmas, public.turma_alunos, public.simulados,
  public.simulado_questoes, public.liberacoes_simulado,
  public.tentativas, public.tentativa_respostas from anon;
grant select, insert, update, delete on public.turmas, public.turma_alunos,
  public.simulados, public.simulado_questoes, public.liberacoes_simulado
  to authenticated;
grant select on public.tentativas, public.tentativa_respostas to authenticated;
grant all on public.turmas, public.turma_alunos, public.simulados,
  public.simulado_questoes, public.liberacoes_simulado,
  public.tentativas, public.tentativa_respostas to service_role;

revoke all on function public.pode_ver_simulado(uuid) from public, anon;
revoke all on function public.meus_simulados_liberados() from public, anon;
revoke all on function public.questoes_do_simulado(uuid) from public, anon;
revoke all on function public.iniciar_tentativa(uuid, text, uuid) from public, anon;
revoke all on function public.responder_tentativa(uuid, bigint, text) from public, anon;
revoke all on function public.entregar_tentativa(uuid) from public, anon;
revoke all on function public.liberar_simulado_equipe(uuid, text, text, uuid, uuid, timestamptz) from public, anon;

grant execute on function public.pode_ver_simulado(uuid) to authenticated, service_role;
grant execute on function public.meus_simulados_liberados() to authenticated, service_role;
grant execute on function public.questoes_do_simulado(uuid) to authenticated, service_role;
grant execute on function public.iniciar_tentativa(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.responder_tentativa(uuid, bigint, text) to authenticated, service_role;
grant execute on function public.entregar_tentativa(uuid) to authenticated, service_role;
grant execute on function public.liberar_simulado_equipe(uuid, text, text, uuid, uuid, timestamptz) to authenticated, service_role;

commit;

-- Rollback (só com backup e antes de importar/liberar qualquer coisa):
-- drop function if exists public.liberar_simulado_equipe(uuid, text, text, uuid, uuid, timestamptz);
-- drop function if exists public.entregar_tentativa(uuid);
-- drop function if exists public.responder_tentativa(uuid, bigint, text);
-- drop function if exists public.iniciar_tentativa(uuid, text, uuid);
-- drop function if exists public.questoes_do_simulado(uuid);
-- drop function if exists public.meus_simulados_liberados();
-- drop function if exists public.pode_ver_simulado(uuid);
-- drop table if exists public.tentativa_respostas;
-- drop table if exists public.tentativas;
-- drop table if exists public.liberacoes_simulado;
-- drop table if exists public.simulado_questoes;
-- drop table if exists public.simulados;
-- drop table if exists public.turma_alunos;
-- drop table if exists public.turmas;
-- (colunas novas de questoes podem ficar: são aditivas e o app atual as ignora)
