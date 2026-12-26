// Corretor assistido de redação IFRN (artigo de opinião).
// Rubrica de referência: grade oficial 20/20/60 (Edital 29/2019), versionada.
// Nota preliminar de IA nunca é nota da banca; alertas vão para revisão humana.

export const RUBRICA_IFRN = {
  versao: 'ifrn-20-20-60-v1',
  fonte: 'Orientações e critérios de avaliação da redação IFRN (Edital 29/2019); confirmar ano a ano antes de liberar.',
  criterios: [
    { id: 'estrutura', nome: 'Estrutura', maximo: 20, faixas: [0, 4, 8, 12, 16, 20] },
    { id: 'organizacao', nome: 'Organização linguístico-textual', maximo: 20, faixas: [0, 5, 10, 15, 20] },
    { id: 'coesao', nome: 'Textualidade · Coesão', maximo: 20, faixas: [0, 5, 10, 15, 20] },
    { id: 'coerencia', nome: 'Textualidade · Coerência', maximo: 20, faixas: [0, 5, 10, 15, 20] },
    { id: 'argumentacao', nome: 'Textualidade · Construção da argumentação', maximo: 20, faixas: [0, 5, 10, 15, 20] },
  ],
};

export const CHECKLIST_REDACAO_IFRN = [
  'Meu título anuncia minha posição (não copia a pergunta)?',
  'Na introdução, respondo à pergunta do tema com um lado claro?',
  'Anunciei dois motivos e desenvolvi um em cada parágrafo do meio?',
  'Cada desenvolvimento abre com conectivo e tem uma ideia central?',
  'Usei um repertório por parágrafo e expliquei o que ele prova?',
  'A conclusão retoma minha tese sem trazer argumento novo?',
  'Assinei só com o pseudônimo indicado (ou não assinei, se o ano não pede)?',
  'Passei de 8 linhas autorais e não copiei trechos dos textos motivadores?',
  'Reli procurando erro de concordância, acento e pontuação?',
];

export const ESQUELETO_REDACAO_IFRN = [
  ['posicao', 'Minha posição (sim / não / intermediária)'],
  ['motivo1', 'Motivo 1'],
  ['motivo2', 'Motivo 2'],
  ['titulo', 'Título: [tema]: [avaliação/consequência]'],
  ['repertorio', 'Introdução · repertório de abertura (série/filme/dado/fato)'],
  ['ponte', 'Introdução · ponte para o Brasil / recorte do tema'],
  ['tese', 'Introdução · tese: [posição] porque [motivo 1] e [motivo 2]'],
  ['d1', 'Desenvolvimento 1 · [conectivo de prioridade], [tópico frasal]. [Repertório]. Logo, [análise]'],
  ['d2', 'Desenvolvimento 2 · [conectivo de adição], [tópico frasal]. [Repertório]. Assim, [análise]'],
  ['conclusao', 'Conclusão · [conectivo conclusivo], [retomada da tese]. [Responsabilidade/consequência]'],
];

const normalizar = (s = '') => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

export function pseudonimoDoTema(tema) {
  if (tema?.pseudonimo) return tema.pseudonimo;
  const m = String(tema?.proposta || '').match(/pseud[oô]nimo\s*\**\s*([^.*\n]+)/i);
  return m ? m[1].replace(/\*/g, '').trim() : null;
}

function similaridade(a, b) {
  const A = new Set(normalizar(a).split(' ').filter((w) => w.length > 3));
  const B = new Set(normalizar(b).split(' ').filter((w) => w.length > 3));
  if (!A.size || !B.size) return 0;
  let comuns = 0;
  A.forEach((w) => { if (B.has(w)) comuns += 1; });
  return comuns / Math.min(A.size, B.size);
}

function maiorTrechoCopiado(texto, fonte) {
  const palavras = normalizar(texto).split(' ').filter(Boolean);
  const fonteNorm = ` ${normalizar(fonte)} `;
  let maior = 0;
  for (let i = 0; i < palavras.length; i += 1) {
    let trecho = '';
    for (let j = i; j < Math.min(palavras.length, i + 40); j += 1) {
      trecho = trecho ? `${trecho} ${palavras[j]}` : palavras[j];
      if (j - i + 1 >= 8 && fonteNorm.includes(` ${trecho} `)) maior = Math.max(maior, j - i + 1);
    }
  }
  return maior;
}

// Checagens determinísticas antes do LLM. Não aplicam zero sozinhas no treino:
// geram alertas e revisão humana obrigatória quando a regra oficial é grave.
export function checagensDeterministicas(texto = '', tema = {}) {
  const limpo = String(texto || '').trim();
  const paragrafos = limpo ? limpo.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean) : [];
  const palavras = limpo ? limpo.split(/\s+/).filter(Boolean).length : 0;
  // Estimativa de linhas manuscritas: ~65 caracteres/linha. É estimativa de treino.
  const linhasEstimadas = palavras ? Math.max(paragrafos.length, Math.ceil(limpo.length / 65)) : 0;
  const pseudonimo = pseudonimoDoTema(tema);
  const ultimaLinha = paragrafos[paragrafos.length - 1] || '';
  const assinaturaOk = pseudonimo
    ? normalizar(ultimaLinha) === normalizar(pseudonimo) || normalizar(limpo).endsWith(normalizar(pseudonimo))
    : null;
  const titulo = paragrafos[0] || '';
  const tituloProvavel = paragrafos.length >= 4 && titulo.length <= 90 && !/[.!?]$/.test(titulo);
  const fonteCopia = [tema.proposta, tema.textosMotivadores].filter(Boolean).join('\n');
  const trechoCopiado = fonteCopia ? maiorTrechoCopiado(limpo, fonteCopia) : 0;
  const alertas = [];
  if (!limpo) alertas.push({ codigo: 'em_branco', grave: true, mensagem: 'Redação em branco: nota zero no exame oficial.' });
  if (limpo && linhasEstimadas <= 8) alertas.push({ codigo: 'ate_8_linhas', grave: true, mensagem: 'Até 8 linhas autorais estimadas: no exame oficial, só corrige com mais de 8.' });
  if (pseudonimo && !assinaturaOk) alertas.push({ codigo: 'assinatura', grave: true, mensagem: `Assinatura não confere com o pseudônimo do ano (${pseudonimo}). Nome diferente é identificação indevida e zera; ausência penaliza Estrutura.` });
  if (trechoCopiado >= 12) alertas.push({ codigo: 'copia_motivador', grave: true, mensagem: `Trecho longo idêntico à proposta/motivadores (${trechoCopiado} palavras). Cópia integral zera; restando >8 linhas autorais, teto de metade da textualidade.` });
  if (limpo && paragrafos.length < 4) alertas.push({ codigo: 'paragrafos', grave: false, mensagem: 'Modelo de cursinho: título + 4 parágrafos + assinatura. Confira a estrutura.' });
  if (limpo && !tituloProvavel) alertas.push({ codigo: 'titulo', grave: false, mensagem: 'Título não detectado na primeira linha curta. Título é marca do gênero e entra em Estrutura.' });
  return {
    palavras, paragrafos: paragrafos.length, linhasEstimadas, pseudonimo, assinaturaOk,
    tituloProvavel, trechoCopiadoPalavras: trechoCopiado,
    similaridadeTema: Number(similaridade(limpo, `${tema.tema || ''} ${tema.proposta || ''}`).toFixed(3)),
    alertas,
    revisaoHumanaObrigatoria: alertas.some((a) => a.grave),
  };
}

function faixaValida(criterio, valor) {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 0;
  return criterio.faixas.reduce((melhor, f) => (Math.abs(f - n) < Math.abs(melhor - n) ? f : melhor), criterio.faixas[0]);
}

// Normaliza a saída do LLM: só faixas oficiais, total recalculado, evidência obrigatória.
export function normalizarCorrecao(bruta = {}, checagens = {}) {
  const porId = Object.fromEntries((bruta.criterios || []).map((c) => [c.id, c]));
  const criterios = RUBRICA_IFRN.criterios.map((c) => {
    const item = porId[c.id] || {};
    return {
      id: c.id, nome: c.nome, maximo: c.maximo,
      nota: faixaValida(c, item.nota),
      evidencia: String(item.evidencia || '').slice(0, 280),
      justificativa: String(item.justificativa || '').slice(0, 500),
      feedback: String(item.feedback || '').slice(0, 500),
    };
  });
  let total = criterios.reduce((s, c) => s + c.nota, 0);
  const alertas = [...(checagens.alertas || []), ...(Array.isArray(bruta.alertas) ? bruta.alertas : [])]
    .map((a) => (typeof a === 'string' ? { codigo: 'ia', grave: false, mensagem: a } : a));
  const textualidade = criterios.filter((c) => ['coesao', 'coerencia', 'argumentacao'].includes(c.id)).reduce((s, c) => s + c.nota, 0);
  if (checagens.trechoCopiadoPalavras >= 12 && checagens.linhasEstimadas > 8) {
    total = Math.min(total, total - textualidade + Math.floor(textualidade / 2));
  }
  const confianca = Math.max(0, Math.min(1, Number(bruta.confianca) || 0.5));
  const revisaoHumanaObrigatoria = Boolean(
    checagens.revisaoHumanaObrigatoria || bruta.revisao_humana_obrigatoria || confianca < 0.65 || total >= 95 || total <= 30
    || alertas.some((a) => a.grave || /direitos humanos|fuga|tema diverso|c[oó]pia/i.test(`${a.codigo} ${a.mensagem}`)),
  );
  return {
    rubricaVersao: RUBRICA_IFRN.versao,
    notaPreliminar: total,
    faixaConfianca: Math.round((1 - confianca) * 15),
    criterios,
    alertas,
    feedback: {
      noModelo: (bruta.feedback?.no_modelo || []).slice(0, 3),
      faltou: (bruta.feedback?.faltou || []).slice(0, 3),
      comoFicaria: String(bruta.feedback?.como_ficaria || '').slice(0, 500),
    },
    itensModelo: (bruta.itens_modelo || []).slice(0, 20),
    revisaoHumanaObrigatoria,
    rotulo: 'Correção assistida por IA — nota preliminar, não é nota da banca.',
  };
}

export function promptCorretor(texto, tema, checagens) {
  return `Você é corretor de redação do exame IFRN (artigo de opinião), usando SOMENTE a grade oficial 20/20/60.
Tema-pergunta: ${tema.tema}
Gênero: ${tema.genero || 'artigo de opinião'} · Ano: ${tema.ano} · Pseudônimo: ${checagens.pseudonimo || 'não indicado'}
Proposta: ${tema.proposta || ''}
Checagens determinísticas (não recalcule): ${JSON.stringify(checagens)}

Grade (faixas discretas, escolha só uma faixa de cada):
- estrutura (20; 0/4/8/12/16/20): gênero, título/assinatura, tese, argumentos, conclusão. Gênero diferente = 0 neste aspecto.
- organizacao (20; 0/5/10/15/20): norma escrita, ortografia, acentuação, pontuação, concordância, regência, vocabulário.
- coesao (20; 0/5/10/15/20): elementos coesivos por função, não por palavra rara.
- coerencia (20; 0/5/10/15/20): progressão, manutenção temática, tese-motivos-conclusão.
- argumentacao (20; 0/5/10/15/20): posicionamento, pertinência, consistência, análise após repertório. Repertório decorado sem ponte não sobe nota. Não se posicionar penaliza. Proposta de intervenção detalhada estilo ENEM NÃO é exigida nem premiada.

Regras: tema diverso = alerta grave de zero; enfoque diverso penaliza textualidade sem zerar; desrespeito a direitos humanos = alerta grave (até -10 só após revisão humana, não aplique); a nota não depende da opinião defendida, só da construção; 1ª pessoa do plural e 3ª pessoa são aceitáveis se consistentes.
Modelo de cursinho a conferir item a item (ok|parcial|faltou + evidência): E1 título, E2 assinatura, E3 linhas/cópia, I1 repertório, I2 ponte, I3 tese responde, I4 dois motivos, D1a/D2a conectivo, D1b/D2b tópico frasal distinto, D1c/D2c repertório pertinente, D1d/D2d análise, C1 retomada, C2 sem argumento novo, L1 norma, L2 pessoa consistente, X1 alertas.

Responda SOMENTE JSON válido:
{"criterios":[{"id":"estrutura","nota":16,"evidencia":"trecho curto do aluno","justificativa":"1-2 frases","feedback":"acionável"}],"alertas":[{"codigo":"fuga_tema","grave":true,"mensagem":"..."}],"feedback":{"no_modelo":["..."],"faltou":["..."],"como_ficaria":"frase genérica com [lacunas]"},"itens_modelo":[{"id":"I3","status":"ok","evidencia":"..."}],"confianca":0.8,"revisao_humana_obrigatoria":false}

REDAÇÃO DO ALUNO:
"""
${texto}
"""`;
}

// Montar rascunho nunca apaga o que já está no editor sem escolha explícita:
// modo 'anexar' preserva o texto atual e cola o esqueleto ao final;
// 'substituir' só acontece após confirmação; esqueleto vazio não muda nada.
export function combinarRascunho(atual, novo, modo) {
  const a = String(atual || '');
  const n = String(novo || '').trim();
  if (!n) return a;
  if (!a.trim() || modo === 'substituir') return n;
  if (a.includes(n)) return a;
  return `${a.trimEnd()}\n\n${n}`;
}
