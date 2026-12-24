# Skill: simplificação

Use depois da revisão e antes do PR, principalmente quando o diff é grande. Rode mais de uma vez: cada rodada costuma achar uma simplificação que a anterior não viu.

Procure e remova, sem mudar comportamento:
- código duplicado que pode virar uma função só;
- condição complicada que pode virar leitura direta;
- variável, import ou arquivo que não é mais usado;
- comentário que repete o código em vez de explicar o porquê;
- abstração criada para um uso só;
- nome confuso que obriga quem lê a adivinhar.

Regra: simplificar não é reescrever o app. Se a simplificação mexer em fluxo que funciona, ela precisa do mesmo teste de não regressão da skill de revisão.
