'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../AuthProvider';
import { CORES } from '../../lib/cronograma';
import Header from '../../components/Header';
import { ehEquipe, temRecursoAluno } from '../../lib/acesso';

export default function Desempenho() {
  const { user, profile, acesso, loading } = useAuth();
  const [dados, setDados] = useState(null);

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (ehEquipe(acesso, profile)) { window.location.href = '/professor'; return; }
    supabase.from('qif_estudos').select('agenda, relatorios').eq('user_id', user.id).maybeSingle()
      .then(({ data, error }) => setDados(error ? { erro: true } : data || {}));
  }, [user, loading, acesso, profile]);

  if (!loading && user && !temRecursoAluno(acesso, 'relatorio', profile)) {
    return <main className="max-w-3xl mx-auto p-4"><Header /><div className="card text-sm">Seu plano não inclui relatório e desempenho.</div></main>;
  }

  const relatorios = dados?.relatorios || [];
  const ultimo = relatorios[relatorios.length - 1];
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  return (
    <main className="max-w-3xl mx-auto p-4 space-y-5">
      <Header />
      <h1 className="font-serif text-3xl font-medium">Meu desempenho</h1>
      {!dados && <p>Carregando...</p>}
      {dados?.erro && <p>Não foi possível carregar seu desempenho.</p>}
      {dados && !dados.erro && !ultimo && <p className="card">Entregue um <a href="/simulados" className="underline">simulado</a> para gerar seu relatório e criar sua trilha.</p>}
      {ultimo && (
        <>
          <section className="card">
            <h2 className="font-semibold mb-2">Sua evolução</h2>
            {relatorios.map((r) => <p key={r.id} className="text-sm">{new Date(`${r.data}T12:00`).toLocaleDateString('pt-BR')} · {r.acertos}/{r.total} ({pct(r.acertos, r.total)}%)</p>)}
          </section>
          <section className="card space-y-2">
            <h2 className="font-semibold">Onde você está por área</h2>
            {ultimo.areas.map((a) => (
              <div key={a.area} className="text-sm">{a.area}: {pct(a.total - a.erros, a.total)}% de acertos
                <div className="h-2 rounded-full bg-stone-200"><div className="h-2 rounded-full" style={{ width: `${pct(a.total - a.erros, a.total)}%`, background: CORES[a.area] || '#1A4332' }} /></div>
              </div>
            ))}
          </section>
          <section className="card space-y-2">
            <h2 className="font-semibold">Sua trilha</h2>
            {ultimo.temas.map((t) => {
              const tarefas = (dados.agenda || []).filter((a) => a.tema === t.tema);
              return (
                <p key={t.tema} className="text-sm border-l-4 pl-3" style={{ borderColor: CORES[t.area] || '#1A4332' }}>
                  <b>{t.tema}</b><br />{tarefas.filter((a) => a.feita).length} de {tarefas.length} etapas concluídas
                </p>
              );
            })}
          </section>
        </>
      )}
    </main>
  );
}
