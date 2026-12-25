# IFRN — formato adaptado (sem importar/liberação)

## Fato do piloto 2026
- 40 objetivas: Língua Portuguesa 20 + Matemática 20, alternativas A-D.
- Produção textual fica fora do banco objetivo; não vira questão, simulado nem nota automática.
- 1 anulada no piloto: posição original, gabarito vazio, `pontua=false`.

## Auditoria 4 opções
- Treino/simulado/PDF/explicação iteram `opcoes`: A-D renderiza sem E fantasma.
- Importador aceita 4/5 e agora, para IFRN, exige exatamente 4, LP/Matemática, rejeita produção textual e preserva variantes `2015-VC`/`2016-CANG` na chave.
- Importador grava taxonomia v1/BNCC quando manifesto trouxer; sem isso relatório cai em “Sem classificação v1”.
- Migration 10 (versionada, não aplicada) barra resposta/gabarito fora do nº de opções no treino e simulado.
- Professora: gabarito em lote não oferece E se houver questão A-D selecionada.

## Sequência ciclo IFRN (só LP/Mat)
Semanas 1-4: provas recentes decrescentes disponíveis; 5-8: anteriores fiéis; 9-12: reteste das recentes declarado. Cada simulado mantém ordem/composição oficial da prova; correção ao vivo alterna LP e Matemática, sem rodízio de disciplinas que a prova não cobra. Variantes VC/Canguaretama só entram se formato/gabarito forem equivalentes e chave própria; nunca duplicar questão regular como se fosse outra.

## Taxonomia/BNCC
Usar somente assuntos v1 de Língua Portuguesa e Matemática; BNCC linguagem simples primeiro, código referência. Relatório mostra vazamentos nessas duas disciplinas e cronograma 70/30 LP/Mat. Não inferir desempenho em História/Geografia/Ciências/Química/Física.

## Promessa honesta
“Para o IFRN, o treino é focado no formato da prova: Língua Portuguesa e Matemática, questões oficiais A-D, simulados na ordem da prova e relatório por assunto/BNCC. Produção textual não está incluída no banco objetivo.” Não prometer 6 disciplinas, todas as matérias, aprovação ou prova idêntica.

## Gate antes importar
Pacote Xará completo 2023-2026: manifesto linha a linha, fontes/gabaritos finais, recortes+hashes, anuladas, variantes, QA visual, taxonomia/BNCC por questão. Depois: backup, migration 10, verificação, importação rascunho, regressão A-D responder/correção/PDF/relatório, aprovação Yasmim. Nenhum simulado liberado neste desenho.
