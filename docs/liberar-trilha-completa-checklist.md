# Liberar trilha completa — ordem e checklist de preview

## Por que esta rota existe

Liberar plano, preencher `instituto_alvo` e liberar o simulado inicial eram
três passos separados. O aluno podia ficar com plano ativo, sem instituto e
sem simulado — "liberado" para a professora, bloqueado na prática.

A rota nova `/professor/trilha` faz em um fluxo só:

1. aluno;
2. plano + dias;
3. instituto-alvo + campus (quando aplicável);
4. situação de prova (`com_prova`, `sem_prova`, `confirmar`);
5. simulado inicial/semana, quando o plano e a situação permitem;
6. checklist visível antes de liberar;
7. confirmação relendo matrícula + perfil + liberação no banco.

Os fluxos antigos (`LiberarAcesso`, `SimuladosProfessora`, código de
ativação, upgrade) não foram removidos nem alterados neste PR.

## Ordem segura

1. Backup/export do Supabase.
2. Aplicar `supabase/11_liberar_trilha_completa.sql` no SQL Editor
   (fonte Database), somente com aprovação da Yasmim.
3. Rodar `supabase/11_verificacao_liberar_trilha_somente_leitura.sql`
   e conferir `ok=true`, anon sem executar a RPC e helper interna fechada.
4. Testar o preview em `/professor/trilha` pelo checklist abaixo.
5. Só depois do teste dela: tirar do draft e mergear. Link no menu da
   professora entra depois do preview aprovado, para não mexer na página
   grande neste PR.

Preview antes da migration 11: a tela avisa que a migration falta e nada é
liberado pela metade. Isso é esperado, não é regressão dos fluxos antigos.

## Regras que a RPC garante no banco

- Transação única: matrícula, instituto/campus/situação e liberação do
  simulado confirmam juntos ou nada grava.
- Mesmo aluno + mesmo plano ativo: reaproveita e estende, sem duplicar.
- Outro plano ativo: erro claro pedindo fluxo de upgrade, sem duplicar
  matrícula nem fazer downgrade silencioso.
- Liberação do simulado: upsert aluno+simulado, estende sem encurtar.
- Instituto/campus conhecido sem prova: situação forçada para `sem_prova`
  e simulado bloqueado.
- Situação `confirmar`: exige confirmação explícita da professora.
- Treino + simulado: bloqueado, porque Treino não tem recurso de simulado.
- Autônomo/Completo com prova sem simulado inicial: bloqueado.
- Simulado de outro instituto, semana divergente, arquivado ou
  `aguardando_prova`: erro claro, sem gravar.
- Simulado em rascunho: só libera se "publicar junto" estiver marcado.
- Pós-condição dentro da transação relê matrícula ativa, instituto/situação
  gravados e liberação vigente; se faltar peça, rollback.

## Checklist de preview (Yasmim testa antes do merge)

### Novo fluxo

- [ ] Professora abre `/professor/trilha` e vê o checklist incompleto.
- [ ] Aluno teste + Completo + IFPE + campus com prova + semana 1:
      libera, confirma no banco e aluno vê o simulado após verificar acesso.
- [ ] Repetir a mesma liberação: não duplica matrícula nem liberação;
      só estende/confirma.
- [ ] Aluno com outro plano ativo: erro claro de upgrade, nada duplicado.
- [ ] IFPE campus Barreiros/Belo Jardim/Vitória de Santo Antão:
      situação vira sem prova e simulado fica bloqueado.
- [ ] Instituto sem prova conhecido: idem, sem promessa de simulado.
- [ ] Situação a confirmar sem marcar confirmação: não libera.
- [ ] Treino com simulado: bloqueado com erro claro.
- [ ] Autônomo/Completo com prova sem escolher simulado: bloqueado.
- [ ] Simulado rascunho sem "publicar junto": bloqueado; com a marcação,
      publica e libera no mesmo ato.
- [ ] Simulado `aguardando_prova`: bloqueado.

### Regressão — melhoria, não pioria

- [ ] Sem plano: continua na ativação, sem listar questões/simulado.
- [ ] Treino: lista, responde, explicação ao acertar e errar, PDF sem gabarito.
- [ ] Autônomo/Completo: simulado liberado abre, assunto não aparece antes
      de responder, gabarito só depois de entregar.
- [ ] Professora: fluxos antigos de liberar acesso, código, suspender/
      reativar, publicar/liberar simulado e aprovar relatório continuam.
- [ ] PDF da equipe com gabarito continua saindo.
- [ ] Upgrade de plano continua sem duplicar matrícula.

## Build/testes deste PR

- Build local não rodado: o checkout clonado foi sinalizado na checagem de
  risco de execução, então nenhum código do repositório foi executado
  localmente. O build que vale é o preview da Vercel deste PR.
- Migration não aplicada em produção neste PR.
- Sem merge sem teste da Yasmim.

## Botão visível + fase 1 de polimento (25/12/2026)

- Header da equipe: botão "Liberar trilha" ao lado de "Área do professor",
  com estado ativo por rota; aluno não vê.
- Topo da área do professor: card em destaque "Liberar trilha completa"
  antes das opções de questões, com seções Acesso do aluno / Questões.
- Fase 1 visual sem mudar handler/fluxo: navegação em pílulas, bordas
  suaves nos cards da professora, skeleton no carregamento, empty state
  de filtros, enunciado maior (16px/1.7), alternativas mais espaçadas e
  barra de progresso discreta. Conferir no preview: responder, explicação,
  PDF com/sem gabarito, simulado, relatório e os bloqueios da trilha.
