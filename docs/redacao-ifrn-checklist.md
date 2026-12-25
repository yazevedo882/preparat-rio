# Redação IFRN + regressão piloto — checklist de parada

## Estado
- Migration 12 versionada, **não aplicada** (aprovação separada da Yasmim).
- Sem merge sem teste dela no preview. Nenhum simulado IFRN liberado por este PR.
- Quem corrige a redação e o prazo: **decisão pendente** — fila registra
  `aguardando_correcao`, aluno vê "aguardando correção", sem prazo prometido.
- Amostra nota máxima 2023–2026: pendente fonte oficial, campo rotulado
  pendente no app e no banco. Nunca fabricar.

## Regressão piloto IFRN (dados, 25/12/2026)
- 160 questões, 100% com 4 opções A–D, gabarito fora de A–D: 0.
- Anuladas IFRN-2023-Q21, IFRN-2024-Q17, IFRN-2026-Q37 sem gabarito;
  vínculos anulada pontuando: 0.
- 94 enunciados com **negrito**; renderizador novo mostra negrito/itálico/
  sublinhado sem símbolos (antes o simulado mostrava texto puro com **).
- 30 questões com imagem; 2 recortes em IFRN-2023-Q23, IFRN-2024-Q19,
  IFRN-2024-Q20; 100 com texto de apoio compartilhado.
- Simulados IFRN-S01..S04 rascunho, 40 itens, 240 min; liberações IFRN: 0.
- Responder E em questão A–D: barrado só após migration 10 aplicada
  (PR #10 mergeado, migration ainda não aplicada em produção).

## Preview (antes de merge/liberação)
- [ ] Aluno IFRN Autônomo/Completo vê aba Redação; Treino/sem plano/outro
      instituto não entrega redação.
- [ ] Temas 2023–2026 com proposta, gênero, 240 min e amostra pendente.
- [ ] Digitada: contador linhas/caracteres, rascunho automático, aviso
      branco e ≤8 linhas, entrega entra aguardando correção.
- [ ] Foto: prévia, trocar foto, >10 MB e formato inválido barrados;
      outro aluno não acessa a foto (bucket privado, pasta do aluno).
- [ ] Simulado IFRN: cronômetro 240 min, painel redação do ano, entregar
      sem redação bloqueia, resultado mostra aguardando correção.
- [ ] Professora: /professor/redacoes lista fila, vê texto/foto por link
      privado, registra nota/comentário; aluno vê nota depois.
- [ ] Regressão: treino responder/explicação acerto e erro, PDF aluno sem
      gabarito e equipe com gabarito (anulada rotulada, sem ** visível),
      simulado IFPE/IFBA sem painel de redação, relatório Yane, upgrade,
      sem plano na ativação, assunto oculto antes de responder.
