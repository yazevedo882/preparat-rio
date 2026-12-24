import { supabaseAdmin, autenticar } from '../../../lib/servidor';

export async function GET(request) {
  const { bloqueio, user, equipe } = await autenticar(request);
  if (bloqueio) return bloqueio;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ error: 'Parâmetro id é obrigatório.' }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from('extracoes')
    .select('status, resultado, erro, user_id')
    .eq('id', id)
    .single();

  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!equipe && data.user_id !== user.id) {
    return Response.json({ error: 'Este processamento não pertence à sua conta.' }, { status: 403 });
  }

  const { user_id, ...resposta } = data;
  return Response.json(resposta);
}
