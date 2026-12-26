import { autenticar, supabaseAdmin } from '../../../lib/servidor';
import { agregarCentralCeo, listarPendencias } from '../../../lib/centralCeo';

export const dynamic = 'force-dynamic';

// Central CEO: só equipe e, quando CEO_EMAIL estiver configurada no servidor
// (variável de ambiente da Vercel, nunca no código/repositório público), só
// esse login. Agregações vêm do banco real a cada abertura — sem snapshot.
export async function GET(request) {
  const { bloqueio, perfil } = await autenticar(request, { professor: true });
  if (bloqueio) return bloqueio;

  const ceoEmail = String(process.env.CEO_EMAIL || '').trim().toLowerCase();
  if (ceoEmail && String(perfil.email || '').trim().toLowerCase() !== ceoEmail) {
    return Response.json({ error: 'Central CEO restrita ao login da criadora.' }, { status: 403 });
  }

  const colunas = [
    'instituto', 'ano', 'disciplina', 'disciplina_v1', 'assunto', 'assunto_original',
    'assunto_familia', 'assunto_v1', 'dificuldade', 'anulada', 'chave_estavel',
    'bncc_codigos', 'bncc_o_que_prova_cobra', 'enunciado',
  ].join(', ');

  const questoes = [];
  const pagina = 1000;
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabaseAdmin
      .from('questoes').select(colunas).order('id').range(de, de + pagina - 1);
    if (error) return Response.json({ error: 'Falha ao ler o banco de questões.' }, { status: 500 });
    questoes.push(...(data || []));
    if (!data || data.length < pagina) break;
  }

  const { count: simulados } = await supabaseAdmin
    .from('simulados').select('id', { count: 'exact', head: true });

  return Response.json({
    geradoEm: new Date().toISOString(),
    ceoEmailConfigurado: Boolean(ceoEmail),
    totais: {
      questoes: questoes.length,
      comChave: questoes.filter((q) => q.chave_estavel).length,
      anuladas: questoes.filter((q) => q.anulada).length,
      simulados: simulados ?? null,
    },
    arvore: agregarCentralCeo(questoes),
    pendencias: listarPendencias(questoes),
  });
}
