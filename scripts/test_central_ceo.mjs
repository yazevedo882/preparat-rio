import assert from 'node:assert';
import { agregarCentralCeo, agregarDesempenho, confiancaDe, dificuldadeObservada, listarPendencias, nivelDe } from '../lib/centralCeo.js';

assert.equal(nivelDe('Fácil'), 'facil');
assert.equal(nivelDe('Difícil'), 'avancado');
assert.equal(nivelDe(''), 'sem_classificacao');

const arvore = agregarCentralCeo([
  { instituto: 'IFRN', ano: 2026, disciplina: 'Matemática', assunto: 'Porcentagem simples', assunto_v1: 'Porcentagem', dificuldade: 'Fácil', anulada: false, chave_estavel: 'IFRN-2026-Q01', bncc_codigos: ['EF09MA05'], bncc_o_que_prova_cobra: 'desconto percentual', enunciado: 'Um produto custava 100 reais…', correta: 'A' },
  { instituto: 'IFRN', ano: 2025, disciplina: 'Matemática', assunto: 'Juros compostos', assunto_v1: 'Porcentagem', dificuldade: 'Difícil', anulada: false, chave_estavel: 'IFRN-2025-Q02', bncc_codigos: 'EF09MA05, EF07MA02', bncc_o_que_prova_cobra: 'desconto percentual', enunciado: 'Um capital rende…', correta: 'B' },
  { instituto: 'IFPE', ano: 2027, disciplina: 'Português', assunto: 'Inferência', assunto_v1: 'Interpretação', dificuldade: null, anulada: true, chave_estavel: 'IFPE-2027-Q09', enunciado: 'Leia o texto…', correta: null },
]);

assert.equal(arvore.total, 3);
assert.equal(arvore.anuladas, 1);
const ifrn = arvore.filhos.find((f) => f.nome === 'IFRN');
const porcentagem = ifrn.filhos[0].filhos.find((f) => f.nome === 'Porcentagem');
assert.equal(porcentagem.total, 2);
assert.equal(porcentagem.filhos.length, 2); // subassuntos
assert.equal(porcentagem.bncc[0].valor, 'EF09MA05');
assert.equal(porcentagem.raciocinioRepetido[0].total, 2);
assert.equal(porcentagem.modelos.facil[0].chave, 'IFRN-2026-Q01');
assert.equal(porcentagem.modelos.avancado[0].chave, 'IFRN-2025-Q02');
assert.ok(!JSON.stringify(arvore).includes('"correta"'), 'gabarito nunca vaza');
const pendencias = Object.fromEntries(listarPendencias([
  { chave_estavel: 'A', dificuldade: 'Fácil', bncc_codigos: [], enunciado: 'x', correta: 'A' },
  { instituto: 'IFPE', ano: 2027, anulada: true },
]).map((p) => [p.chave, p]));
assert.equal(pendencias.semNivel.total, 1);
assert.equal(pendencias.semBncc.total, 2);
assert.equal(pendencias.semChave.total, 1);
assert.equal(pendencias.anuladas.itens[0].nome, 'IFPE · 2027');
assert.ok(!JSON.stringify(pendencias).includes('"correta"'), 'gabarito nunca vaza');

// --- Confiança BNCC: baixa fora do ranking, contada à parte ---
assert.equal(confiancaDe('média'), 'media');
assert.equal(confiancaDe('BAIXA'), 'baixa');
assert.equal(confiancaDe(null), 'sem_confianca');
assert.equal(confiancaDe('fora_recorte_EF'), 'sem_confianca');

const comConfianca = agregarCentralCeo([
  { id: 1, instituto: 'IFRN', disciplina: 'Matemática', assunto_v1: 'Porcentagem', assunto_original: 'Desconto', dificuldade: 'Fácil', chave_estavel: 'IFRN-2026-Q01', bncc_codigos: 'EF09MA05', bncc_confianca: 'alta', enunciado: 'a' },
  { id: 2, instituto: 'IFRN', disciplina: 'Matemática', assunto_v1: 'Porcentagem', assunto_original: 'Desconto', dificuldade: 'Fácil', chave_estavel: 'IFRN-2026-Q02', bncc_codigos: 'EF09MA05', bncc_confianca: 'baixa', enunciado: 'b' },
]);
assert.equal(comConfianca.bncc[0].total, 1, 'baixa não entra no ranking BNCC');
assert.equal(comConfianca.bnccExcluidasBaixa, 1);
assert.deepEqual(comConfianca.confianca, { alta: 1, media: 0, baixa: 1, sem_confianca: 0 });

// --- Desempenho real agregado, sem aluno e sem inventar ---
const desempenho = agregarDesempenho([
  { questao_id: 1, acertou: true }, { questao_id: 1, acertou: true },
  { questao_id: 1, acertou: true }, { questao_id: 1, acertou: true },
  { questao_id: 1, acertou: false },
  { questao_id: 2, acertou: null }, // anulada/não pontuável: fora da conta
  { questao_id: null, acertou: true },
]);
assert.equal(desempenho.get(1).respostas, 5);
assert.equal(desempenho.get(1).pctAcerto, 80);
assert.equal(desempenho.get(1).observada, 'fácil na prática');
assert.equal(desempenho.has(2), false);
assert.equal(dificuldadeObservada(100, 2), null, 'poucos dados não vira rótulo');

const comDesempenho = agregarCentralCeo([
  { id: 1, instituto: 'IFRN', disciplina: 'Matemática', assunto_v1: 'Porcentagem', assunto_original: 'Desconto', dificuldade: 'Fácil', chave_estavel: 'IFRN-2026-Q01', enunciado: 'a', correta: 'A' },
  { id: 9, instituto: 'IFRN', disciplina: 'Matemática', assunto_v1: 'Porcentagem', assunto_original: 'Juros', dificuldade: 'Médio', chave_estavel: 'IFRN-2026-Q09', enunciado: 'c' },
], desempenho);
assert.equal(comDesempenho.desempenho.respostas, 5);
assert.equal(comDesempenho.desempenho.pctAcerto, 80);
assert.equal(comDesempenho.desempenho.questoesComDados, 1);
const mat = comDesempenho.filhos[0].filhos[0];
assert.equal(mat.modelos.facil[0].desempenho.pctAcerto, 80);
assert.equal(mat.modelos.medio[0].desempenho, null, 'sem resposta = ainda sem dados');
assert.ok(!JSON.stringify(comDesempenho).includes('user_id'), 'aluno nunca exposto');
assert.ok(!JSON.stringify(comDesempenho).includes('"correta"'), 'gabarito nunca vaza');

const pendBaixa = listarPendencias([
  { chave_estavel: 'X', bncc_confianca: 'baixa', bncc_codigos: 'EF09MA05', dificuldade: 'Fácil', enunciado: 'x' },
]).find((p) => p.chave === 'bnccBaixa');
assert.equal(pendBaixa.total, 1);
assert.equal(pendBaixa.itens[0].nome, 'X');

console.log('test_central_ceo ok');
