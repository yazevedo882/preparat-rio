import { autenticar, supabaseAdmin } from '../../../lib/servidor';
import { agregarCentralCeo, agregarDesempenho, listarPendencias } from '../../../lib/centralCeo';

export const dynamic = 'force-dynamic';

// Central CEO: só equipe e, quando CEO_EMAIL estiver configurada no servidor
// (variável de ambiente da Vercel, nunca no código/repositório público), só
// esse login. Agregações vêm do banco real a cada abertura — sem snapshot.
//
// bncc_confianca só existe depois da migration 17 + patch BNCC aprovado na
// amostra. Antes disso a consulta com a coluna falha e caímos para a lista
// sem ela: a Central continua abrindo e a confiança aparece como
// "sem_confianca", sem quebrar nada (melhoria, não pioria).
//
// Desempenho real: só questao_id + acertou de respostas_aluno (treino) e
// tentativa_respostas (simulado/reteste). Nenhum user_id é selecionado —
// a agregação é por questão/recorte, sem expor aluno. Se a leitura falhar,
// desempenhoDisponivel=false e a tela mostra "ainda sem dados".
async function lerQuestoes(colunas) {
  const questoes = [];
  const pagina = 1000;
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabaseAdmin
      .from('questoes').select(colunas).order('id').range(de, de + pagina - 1);
    if (error) return { questoes: null, error };
    questoes.push(...(data || []));
    if (!data || data.length < pagina) break;
  }
  return { questoes, error: null };
}

async function lerRespostas(tabela) {
  const respostas = [];
  const pagina = 1000;
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabaseAdmin
      .from(tabela).select('questao_id, acertou').range(de, de + pagina - 1);
    if (error) return null;
    respostas.push(...(data || []));
    if (!data || data.length < pagina) break;
  }
  return respostas;
}

export async function GET(request) {
  const { bloqueio, perfil } = await autenticar(request, { professor: true });
  if (bloqueio) return bloqueio;

  const ceoEmail = String(process.env.CEO_EMAIL || '').trim().toLowerCase();
  if (ceoEmail && String(perfil.email || '').trim().toLowerCase() !== ceoEmail) {
    return Response.json({ error: 'Central CEO restrita ao login da criadora.' }, { status: 403 });
  }

  const base = [
    'id', 'instituto', 'ano', 'disciplina', 'disciplina_v1', 'assunto', 'assunto_original',
    'assunto_familia', 'assunto_v1', 'dificuldade', 'anulada', 'chave_estavel',
    'bncc_codigos', 'bncc_o_que_prova_cobra', 'enunciado',
  ];
  const taxMat = ['taxonomia_mat_assunto_codigo', 'taxonomia_mat_assunto_nome',
    'taxonomia_mat_subassunto_codigo', 'taxonomia_mat_subassunto_nome'];
  const familias = ['familia_raciocinio_codigo', 'familia_raciocinio_nome'];
  let leitura = await lerQuestoes([...base, 'bncc_confianca', ...taxMat, ...familias].join(', '));
  if (leitura.error) leitura = await lerQuestoes([...base, 'bncc_confianca', ...taxMat].join(', '));
  if (leitura.error) leitura = await lerQuestoes([...base, ...taxMat].join(', '));
  const confiancaNoBanco = !leitura.error;
  if (leitura.error) leitura = await lerQuestoes(base.join(', '));
  if (leitura.error) return Response.json({ error: 'Falha ao ler o banco de questões.' }, { status: 500 });
  const questoes = leitura.questoes;

  const [treino, tentativas] = await Promise.all([
    lerRespostas('respostas_aluno'),
    lerRespostas('tentativa_respostas'),
  ]);
  const desempenhoDisponivel = treino !== null || tentativas !== null;
  const desempenho = agregarDesempenho([...(treino || []), ...(tentativas || [])]);

  const { count: simulados } = await supabaseAdmin
    .from('simulados').select('id', { count: 'exact', head: true });

  return Response.json({
    geradoEm: new Date().toISOString(),
    ceoEmailConfigurado: Boolean(ceoEmail),
    confiancaNoBanco,
    desempenhoDisponivel,
    totais: {
      questoes: questoes.length,
      comChave: questoes.filter((q) => q.chave_estavel).length,
      anuladas: questoes.filter((q) => q.anulada).length,
      simulados: simulados ?? null,
      respostas: desempenhoDisponivel
        ? [...desempenho.values()].reduce((s, d) => s + d.respostas, 0)
        : null,
    },
    arvore: agregarCentralCeo(questoes, desempenhoDisponivel ? desempenho : undefined),
    // Mesmo banco somando todos os IFs: Todos > disciplina > assunto >
    // subassunto > família, sem exigir instituto para chegar em 3.3/4.3.
    arvorePorDisciplina: agregarCentralCeo(questoes, desempenhoDisponivel ? desempenho : undefined, 'disciplina'),
    pendencias: listarPendencias(questoes),
  });
}
