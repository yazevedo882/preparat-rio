import { supabaseAdmin, autenticar } from '../../../lib/servidor';


const LETRAS = ['A', 'B', 'C', 'D', 'E'];

// Baixa as imagens da questão (só as do nosso Supabase) no formato do Gemini.
async function carregarImagens(questao) {
  const urls = questao.imagens_urls?.length ? questao.imagens_urls : [questao.imagem_url];
  const base = `${process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '')}/storage/`;
  const partes = [];
  for (const url of urls.filter(u => u?.startsWith(base)).slice(0, 3)) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('imagem indisponível');
    const mime_type = r.headers.get('content-type') || 'image/jpeg';
    const data = Buffer.from(await r.arrayBuffer()).toString('base64');
    partes.push({ inline_data: { mime_type, data } });
  }
  return partes;
}

export async function POST(request) {
  const { bloqueio, user, equipe } = await autenticar(request, { recurso: 'treino' });
  if (bloqueio) return bloqueio;
  try {
    const { questao_id } = await request.json();

    if (!equipe) {
      const { data: resposta } = await supabaseAdmin
        .from('respostas_aluno')
        .select('acertou')
        .eq('user_id', user.id)
        .eq('questao_id', questao_id)
        .maybeSingle();
      if (!resposta) return Response.json({ error: 'Responda a questão antes de ver a explicação.' }, { status: 403 });
    }

    // O texto vem do banco, nunca do navegador (evita gravar explicação falsa).
    const { data: questao } = await supabaseAdmin.from('questoes').select('*').eq('id', questao_id).single();
    if (!questao) return Response.json({ explicacao: null }, { status: 404 });
    if (questao.explicacao || questao.explicacao_gerada) {
      return Response.json({ explicacao: questao.explicacao || questao.explicacao_gerada });
    }
    const { enunciado, opcoes, correta, disciplina, assunto } = questao;

    if (!process.env.GEMINI_API_KEY) {
      return Response.json({ explicacao: 'Explicação automática não configurada ainda.' });
    }

    const prompt = `Você é um professor explicando uma questão de prova de Instituto Federal.
Questão de ${disciplina} — ${assunto}:
"${enunciado}"
Alternativas: ${opcoes.map((o, i) => `${LETRAS[i]}) ${o}`).join(' | ')}
A alternativa correta é ${correta}.
Se houver imagens anexadas, use o que elas mostram. Não invente o que não der para ver.
Explique em até 120 palavras, em português, de forma direta e didática, por que essa é a resposta correta e por que as outras alternativas não servem. Você pode usar **negrito** nos termos-chave e *itálico* quando ajudar; não use títulos nem listas.`;

    const imagens = await carregarImagens(questao);

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, ...imagens] }],
          generationConfig: { maxOutputTokens: 800, temperature: 0.3, thinkingConfig: { thinkingBudget: 0 } },
        }),
      }
    );

    const data = await res.json();
    const texto = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!texto) return Response.json({ explicacao: 'Não foi possível gerar a explicação agora.' });

    if (questao_id) {
      await supabaseAdmin.from('questoes').update({ explicacao_gerada: texto }).eq('id', questao_id);
    }

    return Response.json({ explicacao: texto });
  } catch (e) {
    return Response.json({ explicacao: 'Não foi possível gerar a explicação agora.' });
  }
}
