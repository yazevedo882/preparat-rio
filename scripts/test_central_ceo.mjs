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

// --- Famílias por disciplina somando todos os IFs (print 31/12) ---
// Distribuição real escrita: Porcentagem 158 em 7 famílias + 12 fila;
// Área/perímetro 95 em AP1-AP8 + 71 fila, espalhadas por institutos.
const distrib = [
  // [assuntoCod, assuntoNome, subCod, subNome, familiaCod, familiaNome, qtd]
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '1', 'Porcentagem de um total', 39],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '6', 'Voltar ao valor original', 30],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '4', 'Porcentagem do que restou / duas bases', 29],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '2', 'Desconto/aumento com fator', 21],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '5', 'Acréscimos/descontos sucessivos', 19],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '3', 'Comparação de opções/bases', 16],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', '7', 'Mistura', 4],
  ['3', 'Proporcionalidade', '3.3', 'Porcentagem', null, null, 12],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP1', 'Perímetro × área', 4],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP2', 'Retângulo e quadrado', 17],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP3', 'Triângulo e altura', 20],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP4', 'Círculo e circunferência', 9],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP5', 'Figura composta', 9],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP6', 'Área sombreada/diferença', 11],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP7', 'Escala e conversão de unidade de área', 7],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', 'AP8', 'Cercar, pintar, plantar no contexto', 18],
  ['4', 'Geometria plana', '4.3', 'Área e perímetro', null, null, 71],
];
const institutos = ['IFBA', 'IFPE', 'IFRN', 'IFSP'];
const questoesFam = [];
let seq = 0;
for (const [aCod, aNome, sCod, sNome, fCod, fNome, qtd] of distrib) {
  for (let i = 0; i < qtd; i += 1) {
    seq += 1;
    questoesFam.push({
      id: seq, instituto: institutos[seq % institutos.length], disciplina: 'Matemática',
      taxonomia_mat_assunto_codigo: aCod, taxonomia_mat_assunto_nome: aNome,
      taxonomia_mat_subassunto_codigo: sCod, taxonomia_mat_subassunto_nome: sNome,
      familia_raciocinio_codigo: fCod, familia_raciocinio_nome: fNome,
      chave_estavel: `Q${seq}`, enunciado: 'x',
    });
  }
}
const porDisciplina = agregarCentralCeo(questoesFam, undefined, 'disciplina');
assert.equal(porDisciplina.total, 336);
const matematica = porDisciplina.filhos.find((f) => f.nome === 'Matemática');
assert.ok(matematica, 'Todos os IFs > Matemática sem escolher instituto');
assert.equal(matematica.total, 336);
assert.equal(matematica.familias.length, 15, 'ranking completo, sem corte em 12');
assert.equal(matematica.familiasFila, 83);
const subDe = (assuntoNome, subNome) =>
  matematica.filhos.find((f) => f.nome === assuntoNome).filhos.find((f) => f.nome === subNome);
const pct = subDe('3. Proporcionalidade', '3.3 Porcentagem');
assert.equal(pct.total, 170);
assert.equal(pct.familias.length, 7);
assert.equal(pct.familias.reduce((s, f) => s + f.total, 0), 158);
assert.equal(pct.familiasFila, 12);
assert.equal(pct.filhos.reduce((s, f) => s + f.total, 0), 170);
assert.ok(pct.filhos.some((f) => f.nome === 'Sem família (fila)' && f.total === 12));
const area = subDe('4. Geometria plana', '4.3 Área e perímetro');
assert.equal(area.total, 166);
assert.equal(area.familias.length, 8, 'AP1-AP8 completas no recorte 4.3');
assert.equal(area.familias.reduce((s, f) => s + f.total, 0), 95);
assert.equal(area.familiasFila, 71);
assert.ok(area.familias.some((f) => f.valor.startsWith('AP1')), 'AP1 não some do ranking');
assert.ok(area.familias.some((f) => f.valor.startsWith('AP5')), 'AP5 não some do ranking');
assert.ok(area.filhos.some((f) => f.nome === 'Sem família (fila)' && f.total === 71));
// Visão por instituto continua existindo e somando o mesmo total.
const porInstituto = agregarCentralCeo(questoesFam, undefined);
assert.equal(porInstituto.total, 336);
assert.equal(porInstituto.filhos.length, 4);
assert.equal(porInstituto.familias.length, 15);

console.log('test_central_ceo ok');
