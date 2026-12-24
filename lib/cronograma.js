import { supabase } from './supabaseClient';

export const CORES = { 'Língua Portuguesa': '#8A2BA8', 'Matemática': '#2457C5', 'Ciências': '#1F7A4D', 'História': '#A8591A', 'Geografia': '#0F7C86' };

// Cada tema errado vira estudo + revisões em 2 e 7 dias, sem passar da data da prova
export async function salvarRelatorio(id, resultado) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data, error } = await supabase.from('qif_estudos').select('agenda, relatorios, prova_data').eq('user_id', user.id).maybeSingle();
  if (error || data?.relatorios?.some((r) => r.id === id)) return;
  const { estatisticas, questoes } = resultado;
  const temas = estatisticas.temas_com_mais_erro.map(({ tema, qtd }) => ({
    tema, qtd, area: questoes.find((q) => q.tema === tema && !q.acertou)?.area,
  }));
  const novas = temas.flatMap((t, i) => [[1, 'Estudar'], [3, 'Revisar'], [8, 'Refazer questões']].map(([dias, verbo], n) => {
    const d = new Date();
    d.setDate(d.getDate() + dias + i);
    return { id: `${id}-${i}-${n}`, data: d.toLocaleDateString('sv'), texto: `${verbo}: ${t.tema}`, area: t.area, tema: t.tema, auto: true, feita: false };
  })).filter((a) => !data?.prova_data || a.data < data.prova_data);
  const mantidas = (data?.agenda || []).filter((a) => !a.auto || a.feita);
  await supabase.from('qif_estudos').upsert({
    user_id: user.id,
    agenda: [...mantidas, ...novas],
    relatorios: [...(data?.relatorios || []), { id, data: new Date().toLocaleDateString('sv'), total: estatisticas.total, acertos: estatisticas.acertos, areas: estatisticas.por_area, temas }],
  });
}
