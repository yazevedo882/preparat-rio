'use client';

import { useEffect, useState } from 'react';
import Header from '../../../components/Header';
import RelatorioYane from '../../../components/RelatorioYane';
import { useAuth } from '../../AuthProvider';
import { supabase } from '../../../lib/supabaseClient';
import { ehEquipe } from '../../../lib/acesso';

// Área da professora: aprovar/recusar relatório Yane.
// O aluno só vê o relatório aprovado em /relatorios.
export default function RelatoriosProfessora() {
  const { user, profile, acesso, loading } = useAuth();
  const [itens, setItens] = useState([]);
  const [erro, setErro] = useState('');
  const equipe = ehEquipe(acesso, profile);

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (!equipe) { window.location.href = '/relatorios'; return; }
    supabase.rpc('meus_relatorios_yane').then(({ data, error }) => {
      if (error) setErro(error.message);
      else setItens(Array.isArray(data) ? data : []);
    });
  }, [loading, user, equipe]);

  async function decidir(id, decisao) {
    const { error } = await supabase.rpc('decidir_relatorio_yane', {
      p_relatorio_id: id,
      p_decisao: decisao,
    });
    if (error) setErro(error.message);
    else setItens((atual) => atual.map((i) => (i.relatorio_id === id ? { ...i, status: decisao } : i)));
  }

  if (loading) {
    return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando relatórios...</p></main>;
  }

  const aguardando = itens.filter((i) => i.status === 'aguardando_aprovacao');
  const historico = itens.filter((i) => i.status !== 'aguardando_aprovacao');

  function cartao(i) {
    return (
      <section key={i.relatorio_id} className="card mb-4">
        <p className="text-xs uppercase text-stone-500 mb-3">
          Status: {i.status}{i.gerado_em ? ` · ${new Date(i.gerado_em).toLocaleDateString('pt-BR')}` : ''}
        </p>
        {i.conteudo ? <RelatorioYane conteudo={i.conteudo} /> : <p className="text-sm">Sem conteúdo.</p>}
        {i.status === 'aguardando_aprovacao' && (
          <div className="flex gap-2 mt-4">
            <button onClick={() => decidir(i.relatorio_id, 'aprovado')} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold">Aprovar para o aluno</button>
            <button onClick={() => decidir(i.relatorio_id, 'recusado')} className="border rounded-lg px-4 py-2 text-sm">Recusar</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Relatórios Yane — aprovação</h1>
        <p className="text-sm text-stone-600 mb-5">Gerados pela IA Yane a partir do simulado do aluno. Só aparecem para ele depois da sua aprovação.</p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}
        {equipe && aguardando.length === 0 && <section className="card text-sm mb-4">Nenhum relatório aguardando aprovação.</section>}
        {aguardando.map(cartao)}
        {historico.length > 0 && (
          <>
            <h2 className="font-serif text-2xl font-medium text-[#162921] mt-8 mb-3">Histórico</h2>
            {historico.map(cartao)}
          </>
        )}
      </div>
    </main>
  );
}
