# Central CEO — checklist

Aba `/professor/ceo`, só equipe; com a variável de ambiente `CEO_EMAIL`
configurada na Vercel (servidor, nunca no código — o repositório é público),
só o login da criadora. Sem migration: agregações são lidas do banco real
(`questoes`, `simulados`) a cada abertura, sem gabarito e sem dados de aluno.

Antes do merge:
- [ ] Configurar `CEO_EMAIL` na Vercel (Production + Preview) com o login da professora.
- [ ] Preview logada como professora: pizza instituto → disciplina → assunto → subassunto clicando.
- [ ] Painel BNCC/raciocínio repetido e questões modelo fácil/médio/avançado (sem classificação onde o banco ainda não classificou).
- [ ] Login de aluno: sem link no menu e `/api/central-ceo` responde 403.
- [ ] Regressão: treino responder/explicação/PDF, simulado, redação, liberar trilha, relatórios Yane.
