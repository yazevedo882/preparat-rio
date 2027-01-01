// Agregação da Central CEO: instituto > disciplina > assunto > subassunto.
// Pura e testável. Nunca inclui gabarito nem dados de aluno: só contagens,
// habilidade BNCC, o que a prova cobra (raciocínio repetido), questões
// modelo (chave + enunciado truncado) por nível quando classificado e
// desempenho agregado (acerto) das respostas já registradas, sem expor
// quem respondeu. Tempo por questão e resposta em branco não são
// registrados hoje (resposta é obrigatória A-E): a tela diz "ainda sem
// dados" em vez de inventar número.
//
// Confiança BNCC (coluna bncc_confianca, migration 17 — ainda não aplicada
// em produção; enquanto a coluna não existe, tudo cai em "sem_confianca"):
// questão em confiança BAIXA nunca entra no ranking de habilidade BNCC nem
// sustenta relatório por habilidade — fica contada à parte, na fila de
// revisão humana. Alta e média entram (média com candidatas na
// justificativa do patch, fora do app).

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

export const CONFIANCAS = ['alta', 'media', 'baixa', 'sem_confianca'];

export function confiancaDe(valor) {
  const v = String(valor || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return CONFIANCAS.includes(v) ? v : 'sem_confianca';
}

// Desempenho observado só vira leitura de dificuldade com respostas
// suficientes; abaixo disso é "poucos dados", nunca um rótulo firme.
export const MIN_RESPOSTAS_OBSERVADA = 5;

export function dificuldadeObservada(pctAcerto, respostas) {
  if (!respostas || respostas < MIN_RESPOSTAS_OBSERVADA) return null;
  if (pctAcerto >= 70) return 'fácil na prática';
  if (pctAcerto >= 40) return 'média na prática';
  return 'difícil na prática';
}

// respostas: [{ questao_id, acertou }] de respostas_aluno +
// tentativa_respostas (acertou null = anulada/não pontuável, fora da conta).
// Nenhum user_id entra aqui: a agregação é por questão, sem aluno.
export function agregarDesempenho(respostas) {
  const porQuestao = new Map();
  for (const r of respostas || []) {
    if (r.acertou === null || r.acertou === undefined || r.questao_id == null) continue;
    const atual = porQuestao.get(r.questao_id) || { respostas: 0, acertos: 0 };
    atual.respostas += 1;
    if (r.acertou) atual.acertos += 1;
    porQuestao.set(r.questao_id, atual);
  }
  for (const d of porQuestao.values()) {
    d.pctAcerto = Math.round((d.acertos / d.respostas) * 1000) / 10;
    d.observada = dificuldadeObservada(d.pctAcerto, d.respostas);
  }
  return porQuestao;
}

function novoNo(nome) {
  return {
    nome, total: 0, anuladas: 0, comChave: 0,
    filhos: new Map(), bncc: new Map(), cobra: new Map(), familias: new Map(), familiasFila: 0,
    modelos: { facil: [], medio: [], avancado: [], sem_classificacao: [] },
    niveis: { facil: 0, medio: 0, avancado: 0, sem_classificacao: 0 },
    confianca: { alta: 0, media: 0, baixa: 0, sem_confianca: 0 },
    bnccExcluidasBaixa: 0,
    desempenho: { respostas: 0, acertos: 0, questoesComDados: 0 },
  };
}

function registrar(no, q, desempenhoPorQuestao) {
  no.total += 1;
  if (q.anulada) no.anuladas += 1;
  if (q.chave_estavel) no.comChave += 1;
  const nivel = nivelDe(q.dificuldade);
  no.niveis[nivel] += 1;
  const confianca = confiancaDe(q.bncc_confianca);
  no.confianca[confianca] += 1;
  const codigos = Array.isArray(q.bncc_codigos)
    ? q.bncc_codigos
    : String(q.bncc_codigos || '').split(',').map((s) => s.trim()).filter(Boolean);
  // Trava do relatório por habilidade: baixa confiança não entra no
  // ranking BNCC. Fica contada em bnccExcluidasBaixa e na pendência
  // "BNCC baixa (revisão humana)".
  if (confianca === 'baixa') {
    if (codigos.length) no.bnccExcluidasBaixa += 1;
  } else {
    for (const c of codigos) no.bncc.set(c, (no.bncc.get(c) || 0) + 1);
  }
  const cobra = limpo(q.bncc_o_que_prova_cobra, '');
  if (cobra) no.cobra.set(cobra, (no.cobra.get(cobra) || 0) + 1);
  if (q.familia_raciocinio_codigo) {
    const fam = `${q.familia_raciocinio_codigo} · ${limpo(q.familia_raciocinio_nome, 'Família')}`;
    no.familias.set(fam, (no.familias.get(fam) || 0) + 1);
  } else if (['3.3', '4.3'].includes(q.taxonomia_mat_subassunto_codigo)) {
    // Fila honesta dos subassuntos já etiquetados por família: aparece no
    // ranking do recorte, nunca some nem vira família inventada.
    no.familiasFila += 1;
  }
  const desempenho = q.id != null ? desempenhoPorQuestao?.get(q.id) : undefined;
  if (desempenho && !q.anulada) {
    no.desempenho.respostas += desempenho.respostas;
    no.desempenho.acertos += desempenho.acertos;
    no.desempenho.questoesComDados += 1;
  }
  if (!q.anulada && no.modelos[nivel].length < 2 && q.enunciado) {
    no.modelos[nivel].push({
      chave: q.chave_estavel || `${limpo(q.instituto, '?')}-${limpo(q.ano, '?')}`,
      instituto: limpo(q.instituto, '—'),
      ano: q.ano ?? null,
      enunciado: String(q.enunciado).replace(/\s+/g, ' ').slice(0, 280),
      confianca,
      desempenho: desempenho
        ? { respostas: desempenho.respostas, pctAcerto: desempenho.pctAcerto, observada: desempenho.observada }
        : null,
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
  const d = no.desempenho;
  return {
    nome: no.nome, total: no.total, anuladas: no.anuladas, comChave: no.comChave,
    niveis: no.niveis,
    confianca: no.confianca,
    bnccExcluidasBaixa: no.bnccExcluidasBaixa,
    desempenho: {
      respostas: d.respostas,
      questoesComDados: d.questoesComDados,
      pctAcerto: d.respostas ? Math.round((d.acertos / d.respostas) * 1000) / 10 : null,
      observada: d.respostas ? dificuldadeObservada((d.acertos / d.respostas) * 100, d.respostas) : null,
    },
    bncc: top(no.bncc, 6),
    raciocinioRepetido: top(no.cobra, 4),
    // Ranking completo do recorte selecionado, sem corte: cortar em 12
    // escondia famílias (ex.: AP1/AP5) e misturava a leitura.
    familias: top(no.familias, Infinity),
    familiasFila: no.familiasFila,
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
  { chave: 'bnccBaixa', rotulo: 'BNCC baixa (revisão humana)', falta: (q) => confiancaDe(q.bncc_confianca) === 'baixa' },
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
// desempenhoPorQuestao: Map de agregarDesempenho (opcional; sem ele, a tela
// mostra "ainda sem dados" em vez de número inventado).
// dimensao 'instituto': Todos > instituto > disciplina > assunto >
// subassunto > família. dimensao 'disciplina': Todos > disciplina >
// assunto > subassunto > família, somando todos os IFs — é o caminho para
// ver 3.3/4.3 completos sem escolher um instituto antes.
export function agregarCentralCeo(questoes, desempenhoPorQuestao, dimensao = 'instituto') {
  const porDisciplina = dimensao === 'disciplina';
  const raiz = novoNo('Todos os IFs');
  for (const q of questoes || []) {
    const instituto = porDisciplina ? null : filho(raiz, limpo(q.instituto, 'Sem instituto'));
    const disciplina = filho(instituto || raiz, limpo(q.disciplina_v1 || q.disciplina, 'Sem disciplina'));
    // Taxonomia de Matematica aprovada (migration 18): quando ha codigo,
    // ela manda na arvore; fila sem codigo e demais disciplinas seguem
    // no rotulo original, sem esconder nada.
    const temTaxMat = Boolean(q.taxonomia_mat_subassunto_codigo);
    const assunto = filho(disciplina, temTaxMat
      ? limpo(`${q.taxonomia_mat_assunto_codigo}. ${q.taxonomia_mat_assunto_nome}`, 'Sem assunto')
      : limpo(q.assunto_v1 || q.assunto_familia || q.assunto, 'Sem assunto'));
    const sub = filho(assunto, temTaxMat
      ? limpo(`${q.taxonomia_mat_subassunto_codigo} ${q.taxonomia_mat_subassunto_nome}`, 'Sem subassunto')
      : limpo(q.assunto_original || q.assunto, 'Sem subassunto'));
    const nos = [raiz, instituto, disciplina, assunto, sub].filter(Boolean);
    if (q.familia_raciocinio_codigo) {
      nos.push(filho(sub, `Família ${q.familia_raciocinio_codigo} · ${limpo(q.familia_raciocinio_nome, 'Família')}`));
    } else if (['3.3','4.3'].includes(q.taxonomia_mat_subassunto_codigo)) {
      nos.push(filho(sub, 'Sem família (fila)'));
    }
    for (const no of nos) registrar(no, q, desempenhoPorQuestao);
  }
  return serializar(raiz, porDisciplina ? 4 : 5);
}
