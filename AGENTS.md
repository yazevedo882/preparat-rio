# Questões IF — regras para agentes de código

## Regra principal: melhoria, não pioria

Antes de alterar qualquer fluxo, leia como ele funciona hoje e preserve o que já funciona para a Yasmim e para os alunos. Mudança que quebra fluxo existente não é melhoria, mesmo que o código fique mais bonito.

Fluxos que não podem regredir sem teste explícito:
- responder questão e registrar a resposta;
- ver explicação com IA ao acertar e ao errar, com negrito formatado;
- gerar lista com a quantidade escolhida;
- baixar PDF do aluno sem gabarito e PDF da equipe com gabarito;
- acesso por plano: sem plano não lista questões, Treino treina, Autônomo/Completo acessam relatório e cronograma;
- área da professora: liberar acesso, gerar código, suspender e reativar.

## Antes de abrir PR

Rode, nesta ordem:
1. `skills/revisao-questoes-if/SKILL.md` — revisão de qualidade e não regressão.
2. `skills/simplificacao/SKILL.md` — caça a código verboso, duplicado ou complicado sem necessidade. Rode mais de uma vez se o diff for grande.
3. Build: `npm run build` com variáveis fictícias de Supabase quando necessário.

## Limites

- Nunca mergear sozinho. PR nasce draft e só sai do draft depois do teste da Yasmim.
- Nunca rodar migration no Supabase de produção sem aprovação dela. Migration entra versionada em `supabase/` e o PR diz a ordem de aplicação.
- Nunca expor gabarito ao aluno antes da resposta. Listagem de questões não traz `correta`, `explicacao` nem `explicacao_gerada`.
- Nunca enfraquecer RLS, acesso por plano ou conferência de dono de job para “fazer funcionar”.
- Diff pequeno e revisável. Se a mudança crescer, quebre em PRs menores.
