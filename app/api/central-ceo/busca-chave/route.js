import { autenticar, supabaseAdmin } from '../../../../lib/servidor';
import { candidatosChave, chaveValida } from '../../../../lib/buscaChave';
import { agregarDesempenho } from '../../../../lib/centralCeo';

export const dynamic = 'force-dynamic';

// Busca por chave estável dentro da Central CEO: mesma trava da Central
// (equipe + CEO_EMAIL quando configurada). Só aqui o gabarito aparece,
// porque é conferência da criadora antes de gravar aula — aluno e
// professora comum não acessam esta rota.
export async function GET(request) {
  const { bloqueio, perfil } = await autenticar(request, { professor: true });
  if (bloqueio) return bloqueio;

  const ceoEmail = String(process.env.CEO_EMAIL || '').trim().toLowerCase();
  if (ceoEmail && String(perfil.email || '').trim().toLowerCase() !== ceoEmail) {
    return Response.json({ error: 'Central CEO restrita ao login da criadora.' }, { status: 403 });
  }

  const entrada = new URL(request.url).searchParams.get('chave') || '';
  if (!chaveValida(entrada)) {
    return Response.json(
      { error: 'Chave em formato não reconhecido. Use algo como IFRN-2024-Q22 ou IFPE-2025.1-Q15.' },
      { status: 400 },
    );
  }

  const candidatos = candidatosChave(entrada);
  const { data, error } = await supabaseAdmin
    .from('questoes')
    .select('*')
    .in('chave_estavel', candidatos)
    .limit(1);
  if (error) return Response.json({ error: 'Falha ao buscar a questão.' }, { status: 500 });

  const q = data?.[0];
  if (!q) {
    return Response.json(
      { error: `Questão não encontrada para a chave ${candidatos[candidatos.length - 1]}. Confira instituto, ano/semestre e número — ela pode ainda não ter sido importada.` },
      { status: 404 },
    );
  }

  // Em quais simulados ela está e com que status (rascunho/liberado).
  // Opcional: se a consulta falhar, a questão continua sendo entregue.
  let simulados = [];
  try {
    const { data: vinculos } = await supabaseAdmin
      .from('simulado_questoes')
      .select('simulado_id, numero, pontua')
      .eq('questao_id', q.id);
    if (vinculos?.length) {
      const { data: sims } = await supabaseAdmin
        .from('simulados')
        .select('id, codigo_estavel, titulo, status')
        .in('id', vinculos.map((v) => v.simulado_id));
      const porId = new Map((sims || []).map((s) => [s.id, s]));
      simulados = vinculos.map((v) => ({
        numero: v.numero,
        pontua: v.pontua,
        codigo: porId.get(v.simulado_id)?.codigo_estavel || null,
        titulo: porId.get(v.simulado_id)?.titulo || null,
        status: porId.get(v.simulado_id)?.status || null,
      }));
    }
  } catch { /* status é complementar */ }

  // Desempenho real agregado desta questão (treino + simulado/reteste),
  // sem user_id: acerto observado ou "ainda sem dados" na tela. Tempo por
  // questão e branco não são registrados hoje. Opcional: falha aqui não
  // esconde a questão.
  let desempenho = null;
  try {
    const [treino, tentativas] = await Promise.all([
      supabaseAdmin.from('respostas_aluno').select('questao_id, acertou').eq('questao_id', q.id),
      supabaseAdmin.from('tentativa_respostas').select('questao_id, acertou').eq('questao_id', q.id),
    ]);
    if (!treino.error || !tentativas.error) {
      const agregado = agregarDesempenho([...(treino.data || []), ...(tentativas.data || [])]).get(q.id);
      desempenho = agregado
        ? { respostas: agregado.respostas, pctAcerto: agregado.pctAcerto, observada: agregado.observada }
        : { respostas: 0, pctAcerto: null, observada: null };
    }
  } catch { /* desempenho é complementar */ }

  const imagens = [
    ...(Array.isArray(q.imagens_urls) ? q.imagens_urls : []),
    ...(q.imagem_url ? [q.imagem_url] : []),
  ].filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));

  return Response.json({
    questao: {
      chave: q.chave_estavel,
      instituto: q.instituto ?? null,
      ano: q.ano ?? null,
      provaCodigo: q.prova_codigo ?? null,
      numeroNaProva: q.numero_na_prova ?? null,
      disciplina: q.disciplina_v1 || q.disciplina || null,
      assunto: q.taxonomia_mat_subassunto_codigo
        ? `${q.taxonomia_mat_assunto_codigo}. ${q.taxonomia_mat_assunto_nome}`
        : q.assunto_v1 || q.assunto_familia || q.assunto || null,
      subassunto: q.taxonomia_mat_subassunto_codigo
        ? `${q.taxonomia_mat_subassunto_codigo} ${q.taxonomia_mat_subassunto_nome} (confiança ${q.taxonomia_mat_confianca})`
        : q.assunto_original || null,
      familia: q.familia_raciocinio_codigo
        ? `${q.familia_raciocinio_codigo} · ${q.familia_raciocinio_nome} (confiança ${q.familia_raciocinio_confianca}) — ${q.familia_raciocinio_passo || ''}`
        : null,
      dificuldade: q.dificuldade ?? null,
      bnccCodigos: q.bncc_codigos ?? null,
      bnccConfianca: q.bncc_confianca ?? null,
      desempenho,
      bnccOQueProvaCobra: q.bncc_o_que_prova_cobra ?? null,
      anulada: Boolean(q.anulada),
      gabarito: q.correta ?? null,
      textoApoio: q.texto_apoio ?? null,
      descricaoVisual: q.descricao_visual ?? null,
      enunciado: q.enunciado ?? '',
      opcoes: Array.isArray(q.opcoes) ? q.opcoes : [],
      imagens,
      fonteOficial: q.fonte_oficial ?? null,
      simulados,
    },
  });
}
