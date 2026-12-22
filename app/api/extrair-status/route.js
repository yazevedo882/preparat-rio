import { supabaseAdmin, barrar } from '../../../lib/servidor';


export async function GET(request) {
  const bloqueio = await barrar(request);
  if (bloqueio) return bloqueio;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return Response.json({ error: 'Parâmetro id é obrigatório.' }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from('extracoes')
    .select('status, resultado, erro')
    .eq('id', id)
    .single();

  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json(data);
}
