'use client';

import { useEffect, useState } from 'react';
import Header from '../../components/Header';
import RedacaoEntrega from '../../components/RedacaoEntrega';
import TextoFormatado from '../../components/TextoFormatado';
import { useAuth } from '../AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { ehEquipe, temRecursoAluno } from '../../lib/acesso';
import { TEMAS_REDACAO_IFRN } from '../../lib/redacaoTemas';

function formatarTempo(segundos) {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  return `${h}h${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s`;
}

export default function Redacao() {
  const { user, profile, acesso, loading } = useAuth();
  const [tema, setTema] = useState(null);
  const [historico, setHistorico] = useState([]);
  const [erro, setErro] = useState('');
  const [restante, setRestante] = useState(null);

  const equipe = ehEquipe(acesso, profile);
  const podeRedacao = temRecursoAluno(acesso, 'simulado', profile)
    && (profile?.instituto_alvo || '').toUpperCase() === 'IFRN';

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (equipe) { window.location.href = '/professor/redacoes'; return; }
    if (!podeRedacao) return;
    supabase.rpc('minhas_redacoes').then(({ data, error }) => {
      if (error) {
        if (!/minhas_redacoes|schema cache/i.test(error.message || '')) setErro(error.message);
      } else setHistorico(Array.isArray(data) ? data : []);
    });
  }, [loading, user, podeRedacao, equipe]);

  useEffect(() => {
    if (restante === null || restante <= 0) return;
    const t = setTimeout(() => setRestante(restante - 1), 1000);
    return () => clearTimeout(t);
  }, [restante]);

  if (loading) return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando redação...</p></main>;

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Redação IFRN</h1>
        <p className="text-sm text-stone-600 mb-5">Treine com os temas oficiais dos anos anteriores. Na prova, a redação vale 1/3 da classificação e o tempo total é de 240 min para objetivas + redação.</p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}

        {!podeRedacao && (
          <section className="card text-sm">
            <p>A aba Redação é para alunos do IFRN com plano que inclui simulados. Se seu instituto-alvo é o IFRN, peça à professora para conferir seu cadastro.</p>
          </section>
        )}

        {podeRedacao && !tema && (
          <section className="card space-y-3">
            {TEMAS_REDACAO_IFRN.map((t) => (
              <button key={t.ano} onClick={() => { setTema(t); setRestante(null); }} className="w-full text-left border border-stone-200 rounded-xl p-4 hover:bg-stone-50">
                <span className="block font-semibold text-slate-900">{t.ano} · {t.genero}</span>
                <span className="block text-sm text-stone-700 mt-1"><TextoFormatado texto={t.tema} /></span>
                <span className="block text-xs text-stone-500 mt-2">
                  Tempo total da prova: {t.tempoTotalMin} min · Amostra de redação nota máxima: pendente de fonte oficial
                </span>
              </button>
            ))}
          </section>
        )}

        {podeRedacao && tema && (
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => setTema(null)} className="border rounded-lg px-4 py-2 text-sm">Voltar aos temas</button>
              {restante === null ? (
                <button onClick={() => setRestante(tema.tempoTotalMin * 60)} className="border rounded-lg px-4 py-2 text-sm">
                  Iniciar cronômetro de treino ({tema.tempoTotalMin} min)
                </button>
              ) : (
                <span className={`text-sm font-semibold ${restante <= 600 ? 'text-red-700' : 'text-slate-900'}`}>
                  Tempo restante de treino: {formatarTempo(Math.max(restante, 0))}
                </span>
              )}
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 text-sm space-y-2">
              <p className="font-semibold">Amostra de redação nota máxima {tema.ano}: pendente</p>
              <p className="text-stone-600">Ainda não há amostra com fonte oficial confirmada para este ano. Quando houver publicação oficial ou material autorizado, ela aparece aqui — nenhum texto é rotulado como nota máxima sem essa origem.</p>
              {tema.criterios?.length > 0 && (
                <ul className="list-disc pl-5 text-stone-600">
                  {tema.criterios.map((c) => <li key={c}>{c}</li>)}
                </ul>
              )}
            </div>
            <RedacaoEntrega tema={tema} onEntregue={() => supabase.rpc('minhas_redacoes').then(({ data }) => setHistorico(Array.isArray(data) ? data : []))} />
          </section>
        )}

        {podeRedacao && historico.length > 0 && (
          <section className="card mt-4 space-y-2">
            <h2 className="font-semibold text-slate-900">Minhas redações entregues</h2>
            {historico.map((r) => (
              <p key={r.id} className="text-sm border-b border-stone-100 pb-2">
                {r.instituto} {r.tema_ano} · {r.forma} · {r.status === 'corrigida' ? `nota ${r.nota ?? '—'}` : r.nota_preliminar_ia != null ? `preliminar IA ${r.nota_preliminar_ia} · aguardando revisão humana` : 'aguardando correção'}
                {r.comentario ? <span className="block text-stone-600 mt-1">Feedback da professora: {r.comentario}</span> : ''}
              </p>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
