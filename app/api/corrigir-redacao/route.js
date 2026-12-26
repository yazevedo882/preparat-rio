import { supabaseAdmin, autenticar } from '../../../lib/servidor';
import { checagensDeterministicas, normalizarCorrecao, promptCorretor } from '../../../lib/corretorRedacao';
import { temaRedacaoIFRN } from '../../../lib/redacaoTemas';

// Correção assistida por IA da redação digitada. A entrega já existe no banco;
// aqui só geramos a nota preliminar (faixas oficiais 20/20/60) + feedback.
// Foto vai para revisão humana (OCR/transcrição confirmada ainda não existe).
// Persistência da preliminar depende da migration 14; sem ela, a resposta
// volta ao aluno e a fila humana continua sendo a nota final.
export async function POST(request) {
  const { bloqueio, user, equipe } = await autenticar(request, { recurso: 'simulado' });
  if (bloqueio) return bloqueio;
  if (equipe) return Response.json({ error: 'Conta da professora não envia redação.' }, { status: 403 });
  try {
    const { redacao_id } = await request.json();
    const { data: entrega } = await supabaseAdmin
      .from('redacoes_entregas').select('*').eq('id', redacao_id).eq('user_id', user.id).maybeSingle();
    if (!entrega) return Response.json({ error: 'Redação não encontrada.' }, { status: 404 });
    if (entrega.forma !== 'digitada' || !entrega.texto?.trim()) {
      return Response.json({
        correcao: null, revisaoHumanaObrigatoria: true,
        mensagem: 'Redação em foto entra na fila de revisão humana. Transcrição confirmada ainda não está ativa.',
      });
    }
    // Tema do banco (17 anos em produção); lib é reserva 2023-2026.
    let tema = temaRedacaoIFRN(entrega.tema_ano);
    const { data: temaBanco } = await supabaseAdmin
      .from('redacoes_temas').select('*')
      .eq('instituto', entrega.instituto).eq('ano', entrega.tema_ano).limit(1).maybeSingle();
    if (temaBanco) tema = { ...tema, ...temaBanco, tempoTotalMin: temaBanco.tempo_total_min };
    if (!tema) return Response.json({ error: 'Tema não cadastrado.' }, { status: 404 });

    const checagens = checagensDeterministicas(entrega.texto, tema);
    if (!process.env.ANTHROPIC_API_KEY) {
      return Response.json({
        correcao: null, checagens, revisaoHumanaObrigatoria: true,
        mensagem: 'Correção automática ainda não configurada. Sua redação está na fila de revisão humana.',
      });
    }
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.CORRETOR_REDACAO_MODEL || 'claude-sonnet-4-6',
        max_tokens: 2500,
        temperature: 0.2,
        messages: [{ role: 'user', content: promptCorretor(entrega.texto, tema, checagens) }],
      }),
    });
    const data = await res.json();
    const bruto = data?.content?.map((c) => c.text || '').join('') || '';
    const json = bruto.match(/\{[\s\S]*\}/)?.[0];
    if (!json) throw new Error('resposta sem JSON');
    const correcao = normalizarCorrecao(JSON.parse(json), checagens);

    // Persiste se a migration 14 já estiver aplicada; ignora coluna ausente.
    const { error: erroSalvar } = await supabaseAdmin.from('redacoes_entregas').update({
      nota_preliminar_ia: correcao.notaPreliminar,
      correcao_ia: { ...correcao, checagens },
      revisao_humana_obrigatoria: correcao.revisaoHumanaObrigatoria,
      correcao_ia_em: new Date().toISOString(),
    }).eq('id', entrega.id);
    return Response.json({ correcao, checagens, persistida: !erroSalvar });
  } catch (e) {
    return Response.json({
      correcao: null, revisaoHumanaObrigatoria: true,
      mensagem: 'Não foi possível gerar a correção automática agora. Sua redação continua na fila de revisão humana.',
    });
  }
}
