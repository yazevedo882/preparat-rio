'use client';

import { useEffect, useState } from 'react';
import Header from '../../../components/Header';
import { useAuth } from '../../AuthProvider';
import { supabase } from '../../../lib/supabaseClient';
import { ehEquipe } from '../../../lib/acesso';

// Fila de correção. Quem corrige e em que prazo ainda é decisão da professora:
// a fila só registra a entrega como aguardando correção, sem prometer prazo.
export default function RedacoesProfessora() {
  const { user, profile, acesso, loading } = useAuth();
  const [fila, setFila] = useState([]);
  const [erro, setErro] = useState('');
  const [notas, setNotas] = useState({});
  const [comentarios, setComentarios] = useState({});
  const [fotos, setFotos] = useState({});

  const equipe = ehEquipe(acesso, profile);

  async function carregar() {
    const { data, error } = await supabase.rpc('fila_redacoes');
    if (error) {
      setErro(/fila_redacoes|schema cache/i.test(error.message || '')
        ? 'Redação ainda não ativada no banco. A migration 12 precisa ser aplicada e testada antes.'
        : error.message);
      return;
    }
    setFila(Array.isArray(data) ? data : []);
  }

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (equipe) carregar();
  }, [loading, user, equipe]);

  async function verFoto(item) {
    const { data, error } = await supabase.storage.from('redacoes-alunos').createSignedUrl(item.foto_path, 600);
    if (error) { setErro(error.message); return; }
    setFotos((atual) => ({ ...atual, [item.id]: data.signedUrl }));
  }

  async function corrigir(item) {
    const nota = notas[item.id] === '' || notas[item.id] === undefined ? null : Number(notas[item.id]);
    const { error } = await supabase.rpc('corrigir_redacao', {
      p_redacao_id: item.id,
      p_nota: nota,
      p_comentario: comentarios[item.id] || null,
    });
    if (error) { setErro(error.message); return; }
    carregar();
  }

  if (loading) return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando fila...</p></main>;

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Redações aguardando correção</h1>
        <p className="text-sm text-stone-600 mb-5">Fila registrada sem prazo prometido ao aluno. Defina quem corrige e o prazo antes de divulgar a correção como benefício do plano.</p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}
        {!equipe && <section className="card text-sm">Área restrita à equipe.</section>}
        {equipe && fila.length === 0 && !erro && <section className="card text-sm">Nenhuma redação aguardando correção.</section>}
        {equipe && fila.map((item) => (
          <section key={item.id} className="card mb-4 space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              {item.aluno_nome || 'Aluno'} · {item.instituto} {item.tema_ano} · {item.forma}
            </p>
            {item.forma === 'digitada' && <p className="text-sm whitespace-pre-wrap bg-stone-50 border border-stone-200 rounded-xl p-4">{item.texto}</p>}
            {item.forma === 'foto' && !fotos[item.id] && (
              <button onClick={() => verFoto(item)} className="border rounded-lg px-4 py-2 text-sm">Ver foto (link privado, 10 min)</button>
            )}
            {fotos[item.id] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={fotos[item.id]} alt="Foto da redação do aluno" className="max-w-full rounded-lg border border-stone-200" />
            )}
            <div className="flex flex-wrap gap-2">
              <input type="number" min="0" max="100" placeholder="Nota 0-100" value={notas[item.id] || ''} onChange={(e) => setNotas({ ...notas, [item.id]: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-32" />
              <input type="text" placeholder="Comentário para o aluno" value={comentarios[item.id] || ''} onChange={(e) => setComentarios({ ...comentarios, [item.id]: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2 text-sm flex-1" />
              <button onClick={() => corrigir(item)} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold">Registrar correção</button>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
