import { supabase } from './supabaseClient';

export async function apiFetch(url, opcoes = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  return fetch(url, {
    ...opcoes,
    headers: { ...opcoes.headers, Authorization: `Bearer ${session?.access_token || ''}` },
  });
}
