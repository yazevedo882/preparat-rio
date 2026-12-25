# Relatório Yane — checklist preview (melhoria, não pioria)

Não mergear nem aplicar migration 09 em produção sem aprovação da Yasmim.
Ordem: backup → migration 09 → verificação 09 → preview → testes → aprovação → merge.

## Novo
- [ ] Entregar simulado gera relatório aguardando aprovação.
- [ ] Aluno Autônomo/Completo não vê conteúdo antes da aprovação.
- [ ] Professora aprova/recusa em /relatorios; aluno aprovado vê nota, 3 vazamentos, BNCC em linguagem simples + código referência, recorrência, cronograma 70/30.
- [ ] Reteste mostra 4 caixas quando houver tentativa origem.
- [ ] Transparência IA Yane visível.

## Regressão
- [ ] Sem plano: ativação, sem simulado/relatório.
- [ ] Treino: lista/filtro/contagem, responder, explicação acerto/erro sem asterisco, PDF aluno sem gabarito, sem simulado/relatório.
- [ ] Autônomo/Completo: simulado ordem/tempo, anulada fora nota, imagem+descrição oculta, gabarito só após entrega, assunto não aparece antes da resposta.
- [ ] Professora: área, PDF equipe com gabarito, liberar simulado, upgrade.
- [ ] Outro instituto/sem instituto_alvo sem acesso.

## Correção grants/BNCC
- [ ] Verificação 09: anon/public sem select em relatorios_yane; authenticated com select sob RLS.
- [ ] BNCC aparece como lista de códigos, sem erro se vier texto legado.
