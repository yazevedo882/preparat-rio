import { supabaseAdmin, autenticar } from '../../../lib/servidor';
import { temaRedacaoIFRN } from '../../../lib/redacaoTemas';

// Tema de redação é fator surpresa: só sai do servidor depois que o aluno
// inicia o simulado cronometrado (tentativa aberta dele). Antes disso a aba
// Redação não lista tema nenhum — evita ver antes e preparar fora do tempo.
export async function POST(request) {
  const { bloqueio, user, equipe } = await autenticar(request, { recurso: 'simulado' });
  if (bloqueio) return bloqueio;
  if (equipe) return Response.json({ error: 'Área do aluno.' }, { status: 403 });
  try {
    const { tentativa_id } = await request.json();
    const { data: tentativa } = await supabaseAdmin
      .from('tentativas').select('id, user_id, simulado_id, status')
      .eq('id', tentativa_id).eq('user_id', user.id).maybeSingle();
    if (!tentativa || tentativa.status !== 'aberta' || !tentativa.simulado_id) {
      return Response.json(
        { error: 'O tema só é revelado dentro do simulado iniciado, com o cronômetro rodando.' },
        { status: 403 }
      );
    }
    const { data: simulado } = await supabaseAdmin
      .from('simulados').select('instituto, ano, prova_codigo')
      .eq('id', tentativa.simulado_id).maybeSingle();
    if (!simulado || (simulado.instituto || '').toUpperCase() !== 'IFRN') {
      return Response.json({ error: 'Este simulado não tem redação.' }, { status: 404 });
    }
    let tema = temaRedacaoIFRN(simulado.ano);
    const { data: temaBanco } = await supabaseAdmin
      .from('redacoes_temas').select('*')
      .eq('instituto', 'IFRN').eq('ano', simulado.ano).limit(1).maybeSingle();
    if (temaBanco) {
      tema = {
        ...tema, ...temaBanco,
        tempoTotalMin: temaBanco.tempo_total_min || tema?.tempoTotalMin || 240,
        limiteLinhas: tema?.limiteLinhas,
      };
    }
    if (!tema) return Response.json({ error: 'Tema não cadastrado.' }, { status: 404 });
    return Response.json({ tema });
  } catch (e) {
    return Response.json({ error: e.message || 'Não foi possível revelar o tema.' }, { status: 500 });
  }
}
