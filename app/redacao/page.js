'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '../../components/Header';
import ModeloRedacaoIFRN from '../../components/ModeloRedacaoIFRN';
import { useAuth } from '../AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { ehEquipe, temRecursoAluno } from '../../lib/acesso';

// Aba Redação do aluno: histórico/feedback + modelo geral.
// O tema NÃO aparece aqui: ele é fator surpresa e só é revelado dentro do
// simulado cronometrado já iniciado, junto das questões — como na prova.
export default function Redacao() {
  const { user, profile, acesso, loading } = useAuth();
  const [historico, setHistorico] = useState([]);
  const [erro, setErro] = useState('');

  const equipe = ehEquipe(acesso, profile);
  const podeRedacao = temRecursoAluno(acesso, 'simulado', profile)
    && (profile?.instituto_alvo || '').toUpperCase() === 'IFRN';

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (equipe) { window.location.href = '/professor/redacoes'; return; }
    supabase.rpc('minhas_redacoes').then(({ data, error }) => {
      if (error) {
        if (!/minhas_redacoes|schema cache/i.test(error.message || '')) setErro(error.message);
      } else setHistorico(Array.isArray(data) ? data : []);
    });
  }, [loading, user, equipe]);

  if (loading) return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando redação...</p></main>;

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Redação IFRN</h1>
        <p className="text-sm text-stone-600 mb-5">
          A redação faz parte do simulado, com o cronômetro rodando: o tema é surpresa e só
          aparece quando você inicia o simulado, junto das questões — igual ao dia da prova.
          Depois de entregue, ela fica aqui no histórico com nota e feedback.
        </p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}

        {!podeRedacao && (
          <section className="card text-sm">
            <p>A redação do simulado é para alunos do IFRN com plano que inclui simulados. Se seu instituto-alvo é o IFRN, peça à professora para conferir seu cadastro.</p>
          </section>
        )}

        {podeRedacao && (
          <section className="card space-y-3">
            <p className="text-sm text-stone-700">
              Na prova, a redação vale 1/3 da classificação e o tempo total é de 240 min para
              objetivas + redação. Estude o modelo geral abaixo e faça a redação dentro do simulado.
            </p>
            <Link href="/simulados" className="inline-block bg-emerald-700 text-white rounded-lg px-5 py-2 text-sm font-semibold">
              Ir para os simulados
            </Link>
            <ModeloRedacaoIFRN tema={{ genero: 'artigo de opinião' }} />
          </section>
        )}

        <section className="card mt-4 space-y-2">
          <h2 className="font-semibold text-slate-900">Minhas redações entregues</h2>
          {historico.length === 0 && (
            <p className="text-sm text-stone-600">Nenhuma redação entregue ainda. Ela aparece aqui depois do simulado.</p>
          )}
          {historico.map((r) => (
            <p key={r.id} className="text-sm border-b border-stone-100 pb-2">
              {r.instituto} {r.tema_ano} · {r.forma} · {r.status === 'corrigida' ? `nota ${r.nota ?? '—'}` : r.nota_preliminar_ia != null ? `preliminar IA ${r.nota_preliminar_ia} · aguardando revisão humana` : 'aguardando correção'}
              {r.comentario ? <span className="block text-stone-600 mt-1">Feedback da professora: {r.comentario}</span> : ''}
            </p>
          ))}
        </section>
      </div>
    </main>
  );
}
