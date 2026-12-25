# Questões IF — simulados por instituto: inventário e menor mudança segura

Data: 25/12/2026. Nada aqui foi aplicado em produção, mergeado ou importado.
Diretrizes aprovadas por Yasmim em 25/12/2026 e já refletidas neste pacote:
anulada dentro do simulado na posição original, sem pontuar; imagem como
elemento principal, descrição oculta atrás de “Ver descrição”, ampliar
imagem e preservar texto de apoio original. Ver `ESPECIFICACAO-UI-SIMULADO.md`.
Regra seguida: melhoria, não pioria; branch/PR draft e teste da Yasmim antes
de merge/produção; migration versionada com ordem de aplicação.

## Inventário (repo `yazevedo882/preparat-rio`, main em 8f8105b)

- Next.js 14 + React 18 + Supabase. Sem testes automatizados no repo
  (`package.json` só tem dev/build/start/lint). PRs #3, #4 e #5 mergeados em
  24/12/2026; nenhum PR aberto na leitura de 25/12/2026.
- Fluxos vivos lidos no código:
  - `app/page.js`: lista via RPC `listar_questoes_sem_gabarito` paginada
    (200/página), filtros instituto/ano/disciplina/assunto/padrão/dificuldade
    no cliente, contagem e botão "Gerar lista com X questões", responder via
    RPC `responder_questao_treino` (servidor grava e devolve correta +
    explicação), explicação com IA no acerto e no erro (`/api/explicacao`),
    negrito/itálico renderizados, PDF do aluno sem gabarito e da equipe com
    gabarito via RPC `gabarito_questoes_equipe`, aba Provas lendo tabelas
    `provas`/`prova_questoes` direto, retomar lista via localStorage.
  - Acesso por plano: `lib/acesso.js` (`meu_acesso`), `lib/servidor.js`
    (Bearer + recurso, sem fallback de anon key), migrations
    `supabase/01`–`05`. Recursos: Treino = banco/treino/histórico;
    Autônomo/Completo somam simulado/relatório/cronograma/aulas.
  - `app/professor/page.js`: área da professora (cadastro/extração de
    questões, liberar acesso via `components/LiberarAcesso.js`).
- Schema conhecido (repo + colunas reais confirmadas em 24/12/2026):
  `questoes(id, instituto, ano int, disciplina, assunto, enunciado,
  opcoes jsonb, correta, explicacao, explicacao_gerada, imagem_url,
  imagens_urls, padrao, dificuldade, prova_id, numero_na_prova,
  assunto_original, habilidade, anulada, correta_original)`;
  `respostas_aluno` com unicidade (user_id, questao_id) — segunda resposta
  sobrescreve a primeira, por isso reteste hoje não mede evolução;
  `profiles` já tem `instituto_alvo` e `ano_prova` (migration 01);
  `planos/matriculas/codigos_ativacao` da migration 01.
- Diagnóstico real retornado em 25/12/2026 (somente leitura):
  - Tabelas novas de simulado ainda ausentes; RLS ligado nas existentes.
  - `questoes`: 162 linhas derivadas (IFTM majoritário + amostras soltas),
    `numero_na_prova` NULL em todas, sem duplicata instituto/ano/número.
    Nenhuma questão atual é apagada, renumerada ou recebe chave chutada.
  - `questoes.correta` era NOT NULL. Decisão: migration 06 torna nullable
    com check — NULL só em anulada, A-E obrigatório em não anulada. Sem
    placeholder 'ANULADA'. Treino já filtra anulada=false na listagem e na
    resposta; PDF da equipe parte da listagem sem anuladas.
  - Policy restritiva "Ocultar questões anuladas" escondia anulada até da
    equipe. A 06 recria como `not anulada or eh_equipe()`; aluno continua
    sem select direto em `questoes` (permissive atual só equipe).
  - `profiles`: 2 alunos + 1 professor, todos sem `instituto_alvo`.
    Liberação real fica bloqueada até preencher o alvo de cada aluno,
    inclusive por turma/aluno.
  - `provas` tem leitura pública e `prova_questoes` leitura authenticated:
    não são reutilizadas para simulado e não expõem gabarito sozinhas,
    porque `questoes` direto é só equipe + restritiva de anulada. Apertar
    essas policies é PR de segurança separado, após testar a aba Provas.
  - `questoes.id` sem column_default no diagnóstico pode ser identity;
    a 06 só cria sequence/default se não houver identity/sequence/default.

## Dados (CSV de extração, conferido pelo importador em dry-run)

`../ifba-ifpe-extracao-lote-visual.csv`: 846 questões válidas, 0 erros,
0 chaves duplicadas. IFBA: 11 provas × 36 (2013–2020, 2024–2026; IFBA 2027
ainda aguardando, fora do CSV). IFPE: 15 provas × 30 (2013–2016, 2017.1–
2020.1, 2025.1–2027.1). 26 anuladas sem gabarito. 317 com recorte visual
(caminho local, ainda sem URL). 606 com texto de apoio. 72 questões usam
alternativas `a)` minúsculas (importador aceita). Disciplinas após
normalização: Língua Portuguesa 248, Matemática 248, História 116,
Geografia 114, Ciências da Natureza 90, Ciências Humanas 30.

## O que este pacote entrega (arquivos locais, nada executado)

1. `00-diagnostico-somente-leitura.sql` — rodar primeiro no SQL Editor e
   revisar: colunas/policies/funções reais, duplicatas, alunos sem
   `instituto_alvo`.
2. `06_simulados_liberacoes_tentativas.sql` — migration aditiva e
   rerunnable, com preflight que aborta se o banco divergir:
   - `questoes`: `chave_estavel` única (ex.: `IFPE-2027.1-Q01`),
     `prova_codigo/periodo`, `texto_apoio`, `descricao_visual`, `assunto_familia`,
     `fonte_oficial`, `arquivo_visual`, `pagina_pdf`. Backfill só onde
     (instituto, ano, número) é único; duplicata fica sem chave para
     decisão manual.
   - `simulados` + `simulado_questoes` (ordem original, `pontua=false`
     para anulada na posição original, tipo
     original/adaptado/reteste, reteste aponta para o simulado de origem).
   - `turmas`/`turma_alunos` e `liberacoes_simulado` por instituto, turma
     ou aluno, com janela (liberado_em/expira_em). Professora libera via
     RPC `liberar_simulado_equipe`; nada nasce liberado.
   - Regra dura de instituto em `pode_ver_simulado`: aluno só vê simulado
     do `instituto_alvo` dele (IFTM→IFTM, IFBA→IFBA, IFPE→IFPE) e só com
     recurso `simulado` do plano (Autônomo/Completo). Treino não vê
     simulado; sem plano não vê nada novo.
   - `tentativas` + `tentativa_respostas`: cada simulado/reteste é uma
     tentativa separada; reteste exige `tentativa_origem_id` da tentativa
     original entregue do próprio aluno. `responder_tentativa` não revela
     gabarito; `entregar_tentativa` fecha e devolve nota + gabarito.
   - Não toca em policies/RPCs existentes nem em `respostas_aluno`:
     responder/explicação/lista/PDF/plano/professora seguem idênticos.
3. `07-verificacao.sql` — conferência pós-06, somente leitura.
4. `importar_questoes.py` — dry-run por padrão; `--gerar-sql` gera SQL
   revisável e rerunnable (upsert por chave estável; simulados nascem
   `rascunho`, sem liberação). Anuladas entram no banco e nos simulados,
   na posição original, com `pontua=false`, fora de nota/erro/estatística.
   Descrição de charge/gráfico/imagem vai para `descricao_visual` oculta;
   texto de apoio original embutido no enunciado por padrão (UI atual não
   renderiza a coluna). Recortes visuais NÃO viram
   `imagem_url` (são caminhos locais; falta subir ao Storage e mapear).
5. `CHECKLIST-REGRESSAO.md` — testes por conta (sem plano/Treino/
   Autônomo/professora) antes de merge/produção.

## Ordem segura de aplicação (quando a Yasmim aprovar)

1. Diagnóstico 00 já retornado e reconciliado neste pacote; repetir só se o banco mudar.
2. Backup do Supabase e preencher `instituto_alvo` dos alunos reais.
3. Branch/PR draft no repo com `supabase/06_...sql` + importador (este
   pacote), sem mudança de UI ainda. Preview não deve quebrar: app atual
   ignora tabelas/colunas novas.
4. Rodar a 06 no SQL Editor → verificação 07 → regressão do checklist
   (fluxos antigos) com as 4 contas.
5. Gerar SQL de importação com as sequências IFPE/IFBA, revisar amostra,
   rodar → conferir 846 questões novas por chave, 24 simulados do ciclo
   (12 IFPE + 10 IFBA disponíveis + 2 slots IFBA 2027 aguardando prova)
   e 720 vínculos de ciclo. Sem `--simulados`, o importador cria 1
   simulado-base por prova (26) e 846 vínculos, sem sequência pedagógica.
6. Professora publica 1 simulado de teste e libera para 1 aluno de teste
   do mesmo instituto; validar que aluno de outro instituto e Treino não
   veem. Só então liberar para alunos reais, semana a semana.
7. UI mínima entra no mesmo PR draft para teste em preview, isolada em
   `/simulados` e componente da professora; ela só funciona após a 06.
   Antes da migration, preview deve mostrar pendência sem quebrar treino.
8. PR posterior: treino também gravar em `tentativas` (dual-write mantendo
   `respostas_aluno` como último estado), relatório comparando tentativa
   original × reteste.

## Decisões que faltam da Yasmim

- Preencher `instituto_alvo` de cada aluno: sem isso, nenhuma liberação
  real alcança o aluno, nem por turma/aluno.
- Anulada no simulado: decisão fechada em 25/12/2026 — fica na posição
  original, identificada discretamente, sem contar erro/nota/estatística.
  Não contar como acerto para todos.
- Recortes visuais (317): subir ao bucket `imagens-questoes` e mapear
  `arquivo_visual` → `imagem_url` antes de importar como prova fiel;
  sem isso, questão com figura depende do texto de apoio transcrito.
- Semana do simulado (`semana`) e janela de entrega: campo existe,
  regra de calendário é dela (ciclo de 12 semanas).
- `provas/prova_questoes` antigas: manter aba Provas como está ou migrar
  para `simulados` depois do diagnóstico. Não mexer agora.


## Correção da liberação direta e limpeza de testes (25/12/2026)

Reteste da Yasmim mostrou que liberar direto ainda não refletia para o aluno,
embora código de ativação funcionasse. Hipóteses tratadas no PR #6:
seletor de aluno só por nome confundia contas de teste duplicadas;
`inicio_em` vindo do relógio do aparelho podia ficar no futuro para
`meu_acesso()`; liberar de novo criava matrículas repetidas.

Ordem segura desta correção:
1. Rodar `supabase/00_diagnostico_liberacao_direta.sql` somente leitura e
   conferir funções, matrículas recentes, `inicio_no_futuro` e duplicidades.
2. Backup/export do Supabase.
3. Aplicar `supabase/07_corrige_liberacao_direta_e_exclusao_teste.sql` no
   SQL Editor/Database somente com aprovação. Ela clamp a liberação direta
   para o relógio do banco, reaproveita matrícula ativa do mesmo aluno/plano
   e cria `excluir_matricula_teste` sem apagar conta/perfil/respostas.
4. Rodar a verificação no fim da 07 e retestar: sem plano fica na espera;
   professora libera Autônomo direto pelo nome — e-mail; aluno verifica e
   entra sem código; Treino segue; código continua só para sem conta.
5. Em Matrículas recentes, conferir e-mail, copiar/enviar e excluir uma
   matrícula de teste com confirmação. Antes da 07 a UI cancela e esconde da
   lista padrão; depois da 07 apaga matrícula/códigos/eventos.

## Upgrade de plano pagando a diferença (25/12/2026)

Yasmim escolheu: aluno pede upgrade e paga a diferença. Implementado no PR
draft #6, sem aplicar migration em produção.

Desenho:
- Só upgrade para plano superior: Treino→Autônomo, Treino→Completo e
  Autônomo→Completo. Sem downgrade.
- Preços fechados: Treino R$ 47/mês ou R$ 127/ciclo; Autônomo R$ 150/mês ou
  R$ 397/ciclo; Completo R$ 247/mês ou R$ 697/ciclo.
- Diferença integral da modalidade escolhida, sem proporcional por dias
  restantes: Treino→Autônomo R$ 103 mensal / R$ 270 ciclo;
  Treino→Completo R$ 200 mensal / R$ 570 ciclo;
  Autônomo→Completo R$ 97 mensal / R$ 300 ciclo.
- Data final da matrícula é preservada. Respostas, tentativas, perfil e
  instituto_alvo não são apagados nem recriados.
- Pagamento da diferença é externo nesta etapa. Checkout Hotmart de plano
  cheio não confirma upgrade automaticamente; não há webhook, cupom ou
  confirmação automática inventada. Se houver link específico da diferença,
  configurar `NEXT_PUBLIC_UPGRADE_PAGAMENTO_URL`; contato opcional em
  `NEXT_PUBLIC_UPGRADE_WHATSAPP_URL`. Sem configuração, a tela manda aguardar
  Pix/Hotmart da diferença enviado pela professora.
- Professora vê pedidos pendentes com nome/e-mail/plano atual/alvo/diferença,
  confirma pagamento fora do app e aprova/recusa. Aprovação atualiza a mesma
  matrícula ativa e registra evento; aluno verifica acesso e entra sem código.

Ordem segura:
1. Backup/export do Supabase.
2. Aplicar migrations 06 e 07 na ordem já documentada, testar acesso.
3. Aplicar `supabase/08_upgrade_plano.sql` no SQL Editor/Database somente
   com aprovação; rodar verificação no fim do arquivo.
4. Configurar link de pagamento da diferença, se existir, antes de divulgar.
5. Retestar checklist de upgrade com contas de teste antes de aluno real.

## Endurecimento de grants das RPCs — migration 07b (25/12/2026)

A verificação pós-07 mostrou `anon_pode_executar=true` em
`liberar_matricula_manual`, `excluir_matricula_teste`, `meu_acesso` e
`pode_gerenciar_acesso`. Causa: migrations 01, 02, 07 e 08 revogavam
EXECUTE de `public`, mas não de `anon`; no Supabase, `anon` pode ter grant
explícito por default privileges.

Risco real: as RPCs de equipe têm trava interna
(`pode_gerenciar_acesso`/`eh_equipe`, com `auth.role()='anon'` barrado) e as
do aluno são ligadas a `auth.uid()`, então anon não libera, exclui, resgata
código nem lê acesso alheio por elas. Ainda assim é superfície desnecessária
em função SECURITY DEFINER antes de aluno real. A helper interna
`matricula_vigente_upgrade(uuid)` da 08 não tem trava própria e aceita
`user_id` arbitrário: não pode ficar executável por anon/authenticated.

Ordem segura:
1. Teste funcional da 07 primeiro: liberação direta Autônomo sem código,
   e-mail/copiar em matrículas recentes e exclusão de matrícula de teste.
2. Backup já conferido; aplicar `supabase/07b_endurece_grants_rpc.sql` no
   SQL Editor/Database somente com aprovação. Ela revoga `public`/`anon` de
   todas as funções conhecidas do app, mantém `authenticated` só nas RPCs do
   app/RLS, deixa helper interna e triggers só com `service_role`/dono e
   fecha default privileges para função futura não nascer executável.
3. Rodar `supabase/07b_verificacao_grants_rpc_somente_leitura.sql` inteiro e
   conferir `ok=true` e `anon_pode_executar=false` em toda função presente.
   Funções de upgrade ausentes são normais antes da 08.
4. Regressão sem plano/Treino/Autônomo/professora, incluindo código de
   ativação. Só depois aplicar a 08, já corrigida neste PR para revogar
   `public, anon` e não expor a helper interna a `authenticated`.
