import assert from 'node:assert';
import { checagensDeterministicas, combinarRascunho, normalizarCorrecao, pseudonimoDoTema } from '../lib/corretorRedacao.js';

const tema = {
  ano: 2025, genero: 'artigo de opinião',
  tema: 'O uso de celulares deve ser proibido nas escolas brasileiras?',
  proposta: 'Escreva um ARTIGO DE OPINIÃO. Assine com o pseudônimo **O REI DA NET**.',
};
assert.equal(pseudonimoDoTema(tema), 'O REI DA NET');

const boa = `Celulares: atenção em risco\n\nDocumentários sobre tecnologia retratam dependência. Analogamente, nas escolas brasileiras, o celular disputa atenção. Diante disso, deve ser proibido porque prejudica aprendizagem e convivência.\n\nPrimeiramente, a atenção cai. Nesse sentido, estudos mostram distração. Logo, aprender fica mais difícil.\n\nAdemais, conflitos aumentam. Sob essa perspectiva, filmagens expõem colegas. Assim, a convivência piora.\n\nEm síntese, proibir protege aprendizagem e convivência. Portanto, cabe à escola aplicar a regra.\n\nO REI DA NET`;
const c = checagensDeterministicas(boa, tema);
assert.equal(c.assinaturaOk, true);
assert.equal(c.tituloProvavel, true);
assert.ok(c.linhasEstimadas > 8, c);

const curta = checagensDeterministicas('Acho errado.\n\nNome Real', tema);
assert.ok(curta.alertas.some((a) => a.codigo === 'ate_8_linhas'));
assert.ok(curta.alertas.some((a) => a.codigo === 'assinatura'));
assert.equal(curta.revisaoHumanaObrigatoria, true);

const copia = checagensDeterministicas(`${boa}\n\nEscreva um ARTIGO DE OPINIÃO. Assine com o pseudônimo O REI DA NET sempre agora mesmo hoje`, tema);
assert.ok(copia.trechoCopiadoPalavras >= 8);

const norm = normalizarCorrecao({
  criterios: [
    { id: 'estrutura', nota: 17, evidencia: 'tese', justificativa: 'ok', feedback: 'manter' },
    { id: 'organizacao', nota: 14 }, { id: 'coesao', nota: 15 },
    { id: 'coerencia', nota: 16 }, { id: 'argumentacao', nota: 100 },
  ],
  confianca: 0.9, feedback: { no_modelo: ['tese'], faltou: [], como_ficaria: 'Logo, [x].' },
}, c);
assert.deepEqual(norm.criterios.map((x) => x.nota), [16, 15, 15, 15, 20]);
assert.equal(norm.notaPreliminar, 81);
assert.equal(norm.revisaoHumanaObrigatoria, false);

const extremo = normalizarCorrecao({ criterios: norm.criterios.map((x) => ({ id: x.id, nota: 20 })), confianca: 0.99 }, c);
assert.equal(extremo.notaPreliminar, 100);
assert.equal(extremo.revisaoHumanaObrigatoria, true, '>=95 sempre revisão humana');
// Regressão: montar rascunho não apaga redação existente
assert.equal(combinarRascunho(boa, '', 'anexar'), boa, 'esqueleto vazio preserva');
assert.equal(combinarRascunho(boa, '   ', 'substituir'), boa, 'vazio nunca substitui');
assert.ok(combinarRascunho(boa, 'ESQUELETO', 'anexar').startsWith(boa), 'anexar preserva início');
assert.ok(combinarRascunho(boa, 'ESQUELETO', 'anexar').endsWith('ESQUELETO'));
assert.equal(combinarRascunho(boa, 'ESQUELETO', 'substituir'), 'ESQUELETO');
assert.equal(combinarRascunho('', 'ESQUELETO', 'anexar'), 'ESQUELETO');
assert.equal(combinarRascunho(boa, boa, 'anexar'), boa, 'não duplica');
const { lerRascunho, rascunhoMaisRecente, serializarRascunho, temConteudo } =
  await import('../lib/rascunhoRedacao.js');
const salvo = lerRascunho(serializarRascunho({ texto: boa, campos: { tese: 'x' }, atualizadoEm: 100 }));
assert.equal(salvo.texto, boa); assert.equal(salvo.campos.tese, 'x');
assert.equal(lerRascunho(boa).texto, boa, 'formato antigo restaura');
assert.equal(rascunhoMaisRecente(salvo, { texto: 'novo', campos: {}, atualizadoEm: 200 }).texto, 'novo');
assert.equal(rascunhoMaisRecente(salvo, { texto: 'velho', campos: {}, atualizadoEm: 50 }).texto, boa);
assert.equal(temConteudo({ texto: ' ', campos: {} }), false);
assert.equal(temConteudo({ texto: '', campos: { d1: 'arg' } }), true);
console.log('test_corretor_redacao: ok');
