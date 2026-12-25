'use client';
import { useEffect, useState } from 'react';
import Header from '../../components/Header';
import RelatorioYane from '../../components/RelatorioYane';
import { useAuth } from '../AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { ehEquipe, temRecursoAluno } from '../../lib/acesso';
export default function Relatorios() {
  const { user, profile, acesso, loading } = useAuth();
  const [itens, setItens] = useState([]); const [erro, setErro] = useState('');
  const equipe = ehEquipe(acesso, profile);
  const pode = temRecursoAluno(acesso, 'relatorio', profile);
  useEffect(() => { if (loading) return; if (!user) { window.location.href='/login'; return; } if (equipe) { window.location.href='/professor/relatorios'; return; }
    if (!pode) return;
    supabase.rpc('meus_relatorios_yane').then(({data,error})=>{ if(error) setErro(error.message); else setItens(data||[]); });
  }, [loading,user,pode,equipe]);
  return <main className="min-h-screen flex items-start justify-center p-4"><div className="w-full max-w-3xl"><Header/>
    <h1 className="font-serif text-3xl mb-2">Relatório Yane</h1>
    <p className="text-sm text-stone-600 mb-5">Gerado pela IA Yane a partir do simulado; só aparece para o aluno após aprovação da professora.</p>
    {erro && <p className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 mb-4">{erro}</p>}
    {!pode && <section className="card text-sm">Seu plano atual não inclui relatório.</section>}
    {pode && itens.length===0 && <section className="card text-sm">Nenhum relatório ainda. Entregue um simulado e gere o relatório.</section>}
    {itens.map(i=><section key={i.relatorio_id} className="card mb-4"><p className="text-xs uppercase text-stone-500 mb-3">Status: {i.status}</p>
      {i.conteudo ? <RelatorioYane conteudo={i.conteudo}/> : <p className="text-sm">Aguardando aprovação da professora.</p>}
    </section>)}
  </div></main>;
}
