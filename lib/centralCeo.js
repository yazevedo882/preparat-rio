// Agregação da Central CEO: instituto > disciplina > assunto > subassunto.
// Pura e testável. Nunca inclui gabarito nem dados de aluno: só contagens,
// habilidade BNCC, o que a prova cobra (raciocínio repetido) e questões
// modelo (chave + enunciado truncado) por nível quando classificado.

export const NIVEIS = [
  { chave: 'facil', rotulo: 'Fácil', valores: ['Fácil', 'Facil', 'fácil', 'facil'] },
  { chave: 'medio', rotulo: 'Médio', valores: ['Médio', 'Medio', 'médio', 'medio'] },
  { chave: 'avancado', rotulo: 'Avançado', valores: ['Difícil', 'Dificil', 'difícil', 'dificil', 'Avançado', 'avancado'] },
];

export function nivelDe(dificuldade) {
  const d = String(dificuldade || '').trim();
  for (const n of NIVEIS) if (n.valores.includes(d)) return n.chave;
  return 'sem_classificacao';
}

const limpo = (v, padrao) => {
  const s = String(v ?? '').trim();
  return s || padrao;
};

function novoNo(nome) {
  return {
    nome, total: 0, anuladas: 0, comChave: 0,
    filhos: new Map(), bncc: new Map(), cobra: new Map(),
    modelos: { facil: [], medio: [], avancado: [], sem_classificacao: [] },
    niveis: { facil: 0, medio: 0, avancado: 0, sem_classificacao: 0 },
  };
}

function registrar(no, q) {
  no.total += 1;
  if (q.anulada) no.anuladas += 1;
  if (q.chave_estavel) no.comChave += 1;
  const nivel = nivelDe(q.dificuldade);
  no.niveis[nivel] += 1;
  const codigos = Array.isArray(q.bncc_codigos)
    ? q.bncc_codigos
    : String(q.bncc_codigos || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const c of codigos) no.bncc.set(c, (no.bncc.get(c) || 0) + 1);
  const cobra = limpo(q.bncc_o_que_prova_cobra, '');
  if (cobra) no.cobra.set(cobra, (no.cobra.get(cobra) || 0) + 1);
  if (!q.anulada && no.modelos[nivel].length < 2 && q.enunciado) {
    no.modelos[nivel].push({
      chave: q.chave_estavel || `${limpo(q.instituto, '?')}-${limpo(q.ano, '?')}`,
      instituto: limpo(q.instituto, '—'),
      ano: q.ano ?? null,
      enunciado: String(q.enunciado).replace(/\s+/g, ' ').slice(0, 280),
    });
  }
}

function filho(no, nome) {
  if (!no.filhos.has(nome)) no.filhos.set(nome, novoNo(nome));
  return no.filhos.get(nome);
}

function serializar(no, profundidade) {
  const top = (mapa, limite) =>
    [...mapa.entries()].sort((a, b) => b[1] - a[1]).slice(0, limite)
      .map(([valor, total]) => ({ valor, total }));
  return {
    nome: no.nome, total: no.total, anuladas: no.anuladas, comChave: no.comChave,
    niveis: no.niveis,
    bncc: top(no.bncc, 6),
    raciocinioRepetido: top(no.cobra, 4),
    modelos: no.modelos,
    filhos: profundidade > 0
      ? [...no.filhos.values()].sort((a, b) => b.total - a.total)
          .map((f) => serializar(f, profundidade - 1))
      : [],
  };
}

export const LIMITE_PENDENCIA = 100;

const PENDENCIAS = [
  { chave: 'semNivel', rotulo: 'Sem nível', falta: (q) => nivelDe(q.dificuldade) === 'sem_classificacao' },
  { chave: 'semBncc', rotulo: 'Sem BNCC', falta: (q) => !String(q.bncc_codigos || '').trim() },
  { chave: 'semChave', rotulo: 'Sem chave', falta: (q) => !q.chave_estavel },
  { chave: 'anuladas', rotulo: 'Anuladas', falta: (q) => Boolean(q.anulada) },
];

export function listarPendencias(questoes) {
  return PENDENCIAS.map(({ chave, rotulo, falta }) => {
    const todas = (questoes || []).filter(falta);
    return {
      chave, rotulo, total: todas.length,
      itens: todas.slice(0, LIMITE_PENDENCIA).map((q) => ({
        nome: q.chave_estavel || [q.instituto, q.ano, q.disciplina].filter(Boolean).join(' · '),
        enunciado: String(q.enunciado || '').replace(/\s+/g, ' ').slice(0, 160),
      })),
    };
  });
}

// questoes: linhas de `questoes` sem gabarito (correta nunca é selecionada).
export function agregarCentralCeo(questoes) {
  const raiz = novoNo('Todos os IFs');
  for (const q of questoes || []) {
    const instituto = filho(raiz, limpo(q.instituto, 'Sem instituto'));
    const disciplina = filho(instituto, limpo(q.disciplina_v1 || q.disciplina, 'Sem disciplina'));
    const assunto = filho(disciplina, limpo(q.assunto_v1 || q.assunto_familia || q.assunto, 'Sem assunto'));
    const sub = filho(assunto, limpo(q.assunto_original || q.assunto, 'Sem subassunto'));
    for (const no of [raiz, instituto, disciplina, assunto, sub]) registrar(no, q);
  }
  return serializar(raiz, 4);
}
