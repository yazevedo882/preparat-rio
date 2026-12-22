import { createClient } from '@supabase/supabase-js';

// Sem fallback: se a chave faltar, falha em vez de rodar com a anon key.
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const nega = (error, status) => Response.json({ error }, { status });

// Devolve null se pode seguir, ou a resposta 401/403.
export async function barrar(request, { professor = false } = {}) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token) return nega('Faça login.', 401);
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return nega('Sessão inválida.', 401);
  const { data: perfil } = await supabaseAdmin.from('profiles').select('*').eq('id', data.user.id).single();
  const liberado = perfil?.is_professor || (!professor && perfil?.ativo === true);
  return liberado ? null : nega('Acesso não liberado.', 403);
}
