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

## Refinamento BNCC + desempenho real (PR draft, 26/12/2026)

- [ ] Preview como professora: card "Confiança da classificação BNCC" e
      "Desempenho real neste recorte" em cada nível da pizza; sem respostas
      no recorte, aparece "ainda sem dados", nunca número inventado.
- [ ] Questões modelo mostram acerto observado (ou "ainda sem dados") e a
      busca por chave mostra desempenho + confiança BNCC da questão.
- [ ] Celular: pizza centralizada e legenda legível abaixo, sem corte.
- [ ] Login de aluno: continua sem acesso (403 na API, sem link no menu).
- [ ] Migration 17 (`supabase/17_bncc_confianca.sql`) NÃO aplicada neste PR:
      só roda junto com o patch BNCC, depois da amostra de ~150 aprovada.
      Antes dela, a Central abre igual e confiança = "sem confiança
      registrada". Depois do patch, questão em confiança baixa sai do
      ranking BNCC e aparece na pendência "BNCC baixa (revisão humana)".
- [ ] Tempo por questão e resposta em branco: não registrados hoje
      (resposta obrigatória A-E); a tela declara "ainda sem dados".
