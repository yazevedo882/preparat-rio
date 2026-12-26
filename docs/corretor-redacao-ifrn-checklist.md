# Corretor assistido de redação IFRN + modelo de cursinho — checklist

## Estado
- PR draft, sem merge. Migration 14 versionada, **não aplicada** (aprovação separada).
- Sem migration 14: preliminar aparece ao aluno na entrega, mas não persiste
  nem entra na fila da professora. Com ela: persiste + fila com exceções primeiro.
- Nota preliminar de IA nas faixas oficiais 20/20/60 (Estrutura 4/8/12/16/20;
  Organização e cada subitem de Textualidade 0/5/10/15/20), com evidência,
  feedback em 3 blocos e itens do modelo E1–X1. Nunca rotulada nota da banca.
- Foto: sem OCR/transcrição confirmada ainda → revisão humana direta.
- Amostra nota máxima: continua pendente de fonte oficial. Amostras de
  cursinho servem só calibração interna/teste cego, sem publicar texto de aluno.

## Regressão que não pode quebrar
- [ ] Aluno IFRN entrega digitada e foto; professora não envia redação.
- [ ] Entrega salva mesmo se a correção automática falhar/sem chave.
- [ ] Treino/sem plano/outro instituto não entrega nem corrige redação.
- [ ] Simulado IFRN: cronômetro, painel redação, entregar sem redação bloqueia.
- [ ] Professora registra nota final/comentário; aluno vê feedback recebido.
- [ ] PDF aluno sem gabarito / equipe com gabarito; treino responder/explicação;
      relatório Yane; upgrade; assunto oculto antes de responder.

## Preview do corretor (antes de merge/liberação)
- [ ] Modelo: esqueleto monta rascunho no editor; checklist marcável.
- [ ] Digitada boa: preliminar por critério com evidência + faixa de confiança.
- [ ] ≤8 linhas, assinatura errada, cópia de motivador: alerta + revisão humana.
- [ ] Nota ≥95 ou ≤30 e confiança baixa: revisão humana obrigatória.
- [ ] Foto: mensagem de fila humana, nenhuma nota inventada.
- [ ] Professora: preliminar/alertas na fila, exceções primeiro, nota final dela.
- [ ] Teste cego de calibração nas amostras conhecidas (fora do app) e
      sintéticos de zero antes de prometer prazo/precisão ao aluno.
