import { createClient } from '@supabase/supabase-js';

// Sem fallback: se a chave faltar, falha em vez de rodar com a anon key.
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const nega = (error, status) => Response.json({ error }, { status });

function supabaseComoUsuario(token) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    }
  );
}

export function ehEquipe(perfil) {
  return perfil?.role === 'professor' || perfil?.role === 'admin' || perfil?.is_professor === true;
}

// Autentica e, quando pedido, exige papel de equipe ou recurso do plano.
// Retorna { bloqueio } ou { user, perfil, equipe }.
export async function autenticar(request, { professor = false, recurso = null } = {}) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return { bloqueio: nega('Faça login.', 401) };

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return { bloqueio: nega('Sessão inválida.', 401) };

  const { data: perfil } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, email, ativo, is_professor, role')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!perfil) return { bloqueio: nega('Perfil não encontrado.', 403) };

  const equipe = ehEquipe(perfil);
  if (professor && !equipe) return { bloqueio: nega('Acesso restrito à equipe.', 403) };

  if (recurso && !equipe) {
    const { data: liberado, error: erroRecurso } = await supabaseComoUsuario(token)
      .rpc('tem_recurso', { p_recurso: recurso });
    if (erroRecurso || liberado !== true) {
      return { bloqueio: nega('Seu plano não inclui este recurso.', 403) };
    }
  }

  if (!professor && !recurso && !equipe && perfil.ativo !== true) {
    return { bloqueio: nega('Acesso não liberado.', 403) };
  }

  return { user: data.user, perfil, equipe };
}

// Compatibilidade com as rotas existentes: null se pode seguir, resposta se barrado.
export async function barrar(request, opcoes = {}) {
  const { bloqueio } = await autenticar(request, opcoes);
  return bloqueio || null;
}
