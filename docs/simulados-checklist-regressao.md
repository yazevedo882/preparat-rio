# Checklist de regressão — Questões IF (migration 06 + importação)

Regra: melhoria, não pioria. PR nasce draft; só sai do draft e só vai para
produção depois do teste da Yasmim. Marcar cada item com a conta usada.

## Antes de aplicar

- [ ] Diagnóstico `00-diagnostico-somente-leitura.sql` rodado e revisado
      (colunas, policies por nome, funções, duplicatas, instituto_alvo).
- [ ] Backup/export do Supabase feito.
- [ ] Build do PR passando e registrado no PR (sem workflow automático).

## Fluxos que já funcionavam (não podem regredir)

Conta sem plano:
- [ ] Login cai em "Acesso aguardando liberação"; código de ativação válido
      ativa; código inválido mostra erro sem ativar.

Conta Treino:
- [ ] Lista carrega; filtros instituto/ano/disciplina/assunto refletem na
      contagem e no botão "Gerar lista com X questões" (10/20/30/Todas).
- [ ] Responder errando: registra, mostra correta e explicação formatada
      (sem asteriscos crus).
- [ ] Responder acertando: registra e também mostra explicação.
- [ ] Falha ao registrar não marca erro do aluno e permite tentar de novo.
- [ ] PDF do aluno sai sem gabarito (abrir o arquivo e conferir).
- [ ] Treino NÃO vê simulado liberado (recurso simulado é Autônomo+).

Conta Autônomo/Completo:
- [ ] Tudo do Treino + cronograma/relatório como antes.
- [ ] Vê só simulado liberado do próprio instituto_alvo
      (ex.: aluno IFBA não vê simulado IFPE liberado por instituto/turma).
- [ ] Simulado em rascunho ou sem liberação não aparece.
- [ ] Responder no simulado não revela gabarito antes da entrega.
- [ ] Entregar mostra nota sobre questões pontuáveis e gabarito; tentativa
      original fica guardada.
- [ ] Questão anulada aparece na posição original com “Questão anulada”,
      não conta erro, não entra no denominador da nota nem em estatística
      por disciplina/assunto.
- [ ] Charge/gráfico/imagem aparece como elemento principal e amplia;
      descrição só aparece depois de tocar em “Ver descrição”; texto de
      apoio original continua visível.
- [ ] Reteste cria tentativa nova vinculada à original, sem sobrescrever
      a original nem `respostas_aluno`.

Conta professora/equipe:
- [ ] Área da professora abre; liberar acesso, gerar código, suspender e
      reativar funcionam como antes.
- [ ] PDF da equipe sai com gabarito (abrir o arquivo e conferir),
      inclusive alternativa E rotulada.
- [ ] Publicar simulado e liberar por instituto/turma/aluno; liberar de
      novo atualiza a janela sem duplicar.
- [ ] Aluno de outro instituto continua sem ver, mesmo liberado por turma.

## Depois da importação das 846 questões

- [ ] Contagens da sequência: 846 questões novas com chave estável;
      24 simulados do ciclo (12 IFPE + 10 IFBA + 2 slots IFBA 2027
      aguardando prova); 720 vínculos de ciclo. Questões antigas sem
      chave continuam preservadas.
- [ ] Anulada importada tem correta=NULL; nenhuma não anulada sem gabarito.
- [ ] Aluno sem instituto_alvo não vê simulado nem liberado por aluno/turma.
- [ ] Rodar o SQL de importação de novo não duplica questão nem simulado.
- [ ] Amostra visual: 1 questão com texto de apoio original, 1 com recorte
      visual e descrição oculta atrás de “Ver descrição” (figura ainda sem
      URL — limitação conhecida), 1 anulada visível na posição original sem
      pontuar.
- [ ] Filtro por assunto usa assunto_familia sem explodir a lista de opções.

## Estado ao fechar

- [ ] Registrar: migrations aplicadas/pendentes, PR mergeado ou não,
      produção e main iguais ou não, itens testados × pendentes.
