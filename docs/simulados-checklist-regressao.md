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
- [ ] Liberação direta Autônomo, sem código: escolher aluno já cadastrado
      pelo nome — e-mail, plano Autônomo e tocar “Liberar para aluno
      escolhido”. A confirmação deve nomear aluno, e-mail, plano e validade,
      e a matrícula deve aparecer ativa em Matrículas recentes para o mesmo
      e-mail. Aluno logado confere o e-mail na tela de espera, toca “Já fui
      liberado — verificar acesso” e entra sem digitar código.
- [ ] Liberar de novo o mesmo aluno/plano não cria matrícula repetida depois
      da migration 07; só estende a vigente se o novo fim for maior.
- [ ] Matrículas recentes mostram e-mail cadastrado do aluno/pai, plano,
      status, início/fim, botão “Copiar e-mail” e “Enviar e-mail”. E-mail só
      aparece na área da professora/equipe.
- [ ] Excluir matrícula de teste pede confirmação mostrando aluno, e-mail,
      plano e status. Antes da 07, cancela e some da lista padrão; depois da
      07, apaga só matrícula/códigos/eventos. Conta, perfil e respostas ficam.
      Canceladas/expiradas só aparecem com “Mostrar canceladas/expiradas”.
- [ ] Código de ativação continua como caminho separado para compra sem
      conta ou resgate pelo próprio aluno; resgatar recarrega a sessão.
- [ ] Se a liberação direta mostrar erro, copiar a mensagem inteira antes
      de tentar código. Para conferir se a RPC existe no banco real, rodar
      somente leitura no SQL Editor/Database:
      rodar `supabase/00_diagnostico_liberacao_direta.sql` (somente leitura) e devolver o JSON inteiro.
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

## Upgrade de plano pagando a diferença

Conta sem plano:
- [ ] Continua em "Acesso aguardando liberação"; não consegue pedir upgrade
      antes de ter plano ativo.

Conta Treino:
- [ ] Vê plano atual, validade, Autônomo e Completo como opções superiores.
- [ ] Diferença mensal: Autônomo R$ 103, Completo R$ 200.
- [ ] Diferença do ciclo: Autônomo R$ 270, Completo R$ 570.
- [ ] Pedir Autônomo cria 1 pedido pendente; pedir de novo não duplica.
- [ ] Cancelar pedido pendente mantém Treino e permite pedir outro depois.
- [ ] Treino continua treinando e PDF do aluno continua sem gabarito.

Conta Autônomo:
- [ ] Vê só Completo como upgrade; diferença R$ 97 mensal / R$ 300 ciclo.
- [ ] Não vê downgrade para Treino.
- [ ] Simulado/relatório/cronograma continuam como antes do pedido.

Conta Completo:
- [ ] Não vê opção de upgrade; tela diz que já está no plano mais alto.

Conta professora/equipe:
- [ ] Pedidos pendentes mostram nome, e-mail cadastrado, instituto-alvo,
      plano atual/alvo, modalidade, diferença e validade. E-mail só na equipe.
- [ ] Recusar pedido não muda plano nem matrícula do aluno.
- [ ] Aprovar só depois de confirmar pagamento da diferença fora do app;
      checkout de plano cheio não é confirmação automática.
- [ ] Aprovar Treino→Autônomo atualiza a mesma matrícula, preserva fim,
      respostas e instituto_alvo; aluno verifica acesso e ganha simulado.
- [ ] Aprovar Autônomo→Completo libera ao vivo/acompanhamento sem criar
      segunda matrícula ativa fantasma.
- [ ] Aluno de outro instituto continua sem ver simulado alheio após upgrade.
- [ ] Liberar acesso direto, código de ativação, suspender/reativar e PDF da
      equipe com gabarito continuam funcionando.

## Grants das RPCs — migration 07b

- [ ] Teste funcional da 07 aprovado antes da 07b: liberação direta sem
      código, e-mail/copiar e exclusão de matrícula de teste.
- [ ] Migration 07b aplicada uma vez, sem erro; verificação somente-leitura
      devolve `ok=true` e `anon_pode_executar=false` em toda função presente.
- [ ] Sem plano: login cai em aguardando liberação; código válido ativa;
      código inválido não ativa.
- [ ] Treino: lista, responder acerto/erro com explicação, PDF sem gabarito.
- [ ] Autônomo: simulados e demais recursos como antes; sem simulado
      liberado, tela vazia sem quebrar.
- [ ] Professora: liberar direto, gerar código, suspender/reativar, excluir
      matrícula de teste e PDF da equipe com gabarito.
- [ ] Aluno comum não libera matrícula, não exclui matrícula, não gera
      código e não vê e-mail/pedidos da equipe (trava interna continua).
- [ ] Depois da 08: repetir a verificação 07b; funções de upgrade presentes
      com `anon_pode_executar=false` e helper interna sem authenticated.
