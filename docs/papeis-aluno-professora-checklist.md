# Papéis aluno × professora — checklist de preview

Separação pedida pela Yasmim (25/12/2026): cada conta vê só a sua área.

## Professora (equipe)
- Menu: Área do professor · Liberar trilha · Analisar prova · Redações
  recebidas · Relatórios Yane · Banco / PDF.
- `/professor`: liberar trilha, analisar prova, redações recebidas,
  relatórios Yane, banco/PDF com gabarito, questões, simulados por
  instituto, liberar acesso/upgrades.
- `/analise-erros`: só professora (PDF/fotos da prova do aluno).
- `/professor/redacoes`: redações recebidas, fila aguardando + histórico
  de feedback (nota/comentário editáveis). Ela não envia redação.
- `/professor/relatorios`: aprovar/recusar Yane + histórico.
- `/` vira Banco/PDF com gabarito: sem aba Provas, sem gerar lista de
  treino, sem cronograma do aluno.
- Redirecionada de `/simulados`, `/desempenho`, `/upgrade` para
  `/professor`; de `/redacao` para `/professor/redacoes`; de `/relatorios`
  para `/professor/relatorios`.

## Aluno
- Menu: Treino · Simulados · Redação (IFRN) · Desempenho · Relatório
  Yane · Upgrade, conforme plano/instituto.
- `/`: treino + provas, lista na quantidade escolhida, responder,
  explicação ao acertar/errar, PDF sem gabarito.
- `/simulados`, `/desempenho`, `/relatorios` (só aprovado/aguardando,
  sem botão de aprovar), `/redacao` enviar digitada/foto e ver feedback
  recebido, `/upgrade`.
- `/analise-erros` mostra aviso de ferramenta da professora e link para
  o desempenho dele.
- `/professor/redacoes` e `/professor/relatorios` redirecionam para a
  área dele; `/professor` e `/professor/trilha` seguem restritos com
  explicação.

## Banco
- Migration `supabase/13_papeis_redacoes_historico.sql` versionada, NÃO
  aplicada neste PR: fila passa a incluir corrigidas (histórico) e
  `registrar_redacao`/upload de foto bloqueiam conta da equipe.
- Antes da migration 13, a tela da professora mostra a fila de
  aguardando (migration 12) e o histórico fica vazio — sem quebrar.
- Ordem: backup → migration 13 com aprovação → verificação 13
  `ok=true` → preview → merge.

## Regressão (melhoria, não pioria)
- [ ] Sem plano: ativação, sem listar questões/simulado.
- [ ] Treino aluno: lista quantidade, responder registra, explicação
      acerto/erro formatada, PDF aluno sem gabarito.
- [ ] Professora: PDF equipe com gabarito, liberar acesso/código/
      suspender/reativar, liberar trilha sem duplicar, upgrade pedidos.
- [ ] Simulado aluno: ordem, anulada fora da nota, gabarito só após
      entregar, redação IFRN bloqueia entrega sem redação.
- [ ] Relatório Yane: aluno não vê antes da aprovação; professora
      aprova em `/professor/relatorios`.
- [ ] Redação: aluno envia digitada/foto, professora corrige, aluno vê
      nota/feedback; professora não consegue enviar como aluna.
- [ ] Analisar prova: professora analisa; aluno é barrado com aviso.
