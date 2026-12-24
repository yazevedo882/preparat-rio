import { supabase } from './supabaseClient';
import { salvarRelatorio } from './cronograma';

export async function apiFetch(url, opcoes = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const res = await fetch(url, {
    ...opcoes,
    headers: { ...opcoes.headers, Authorization: `Bearer ${session?.access_token || ''}` },
  });
  // Relatório de simulado pronto: guarda no desempenho e monta o cronograma
  if (url.startsWith('/api/extrair-status')) {
    try {
      const d = await res.clone().json();
      if (d.resultado?.tipo === 'analise_erros') {
        await salvarRelatorio(new URL(url, location.origin).searchParams.get('id'), d.resultado);
      }
    } catch (e) { console.error(e); }
  }
  return res;
}
