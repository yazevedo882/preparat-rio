import assert from 'node:assert';
import { agregarCentralCeo, listarPendencias, nivelDe } from '../lib/centralCeo.js';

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
console.log('test_central_ceo ok');
