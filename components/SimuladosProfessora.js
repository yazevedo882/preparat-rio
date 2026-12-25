'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export default function SimuladosProfessora() {
  const [simulados, setSimulados] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [alunoPorSimulado, setAlunoPorSimulado] = useState({});
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [carregando, setCarregando] = useState(true);

  async function carregar() {
    setCarregando(true);
    const [{ data: sims, error: erroSims }, { data: perfis, error: erroPerfis }] = await Promise.all([
      supabase.from('simulados').select('*').order('instituto').order('semana'),
      supabase.from('profiles').select('id, nome, email, instituto_alvo, role').eq('role', 'aluno').order('nome'),
    ]);
    if (erroSims) {
      setErro(/simulados|schema cache|relation/i.test(erroSims.message || '')
        ? 'Migration 06 ainda não aplicada: simulados indisponíveis neste preview.'
        : erroSims.message);
    } else {
      setSimulados(sims || []);
      setAlunos(perfis || []);
      if (erroPerfis) setErro(erroPerfis.message);
    }
    setCarregando(false);
  }

  useEffect(() => { carregar(); }, []);

  async function publicar(item) {
    setErro(''); setSucesso('');
    const { error } = await supabase.from('simulados')
      .update({ status: 'publicado', atualizado_em: new Date().toISOString() })
      .eq('id', item.id);
    if (error) setErro(error.message);
    else { setSucesso(`${item.titulo} publicado.`); carregar(); }
  }

  async function liberar(item, escopo) {
    setErro(''); setSucesso('');
    const alunoId = alunoPorSimulado[item.id] || null;
    if (escopo === 'aluno' && !alunoId) {
      setErro('Escolha o aluno antes de liberar.');
      return;
    }
    const { error } = await supabase.rpc('liberar_simulado_equipe', {
      p_simulado_id: item.id,
      p_escopo: escopo,
      p_instituto: escopo === 'instituto' ? item.instituto : null,
      p_turma_id: null,
      p_user_id: escopo === 'aluno' ? alunoId : null,
      p_expira_em: null,
    });
    if (error) setErro(error.message);
    else setSucesso(`Liberação registrada para ${item.titulo}.`);
  }

  if (carregando) return <p className="text-sm text-stone-500">Carregando simulados...</p>;

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl p-5 space-y-4">
      <div>
        <h2 className="font-mono font-bold text-slate-900">Simulados por instituto</h2>
        <p className="text-xs text-stone-500 mt-1">
          Publique primeiro. Aluno sem instituto-alvo igual ao simulado não vê, mesmo com liberação individual.
        </p>
      </div>
      {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{erro}</p>}
      {sucesso && <p className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-lg p-3">{sucesso}</p>}
      {simulados.length === 0 && !erro && <p className="text-sm text-stone-600">Nenhum simulado importado ainda.</p>}
      {simulados.map((item) => {
        const alunosDoInstituto = alunos.filter(
          (a) => (a.instituto_alvo || '').trim().toUpperCase() === item.instituto.toUpperCase()
        );
        return (
          <article key={item.id} className="border border-stone-200 rounded-xl p-4 space-y-3">
            <div>
              <p className="font-semibold text-sm">{item.semana ? `Semana ${item.semana} · ` : ''}{item.titulo}</p>
              <p className="text-xs text-stone-500">{item.instituto} · {item.prova_codigo} · {item.tipo} · {item.status}</p>
            </div>
            {item.status === 'rascunho' && (
              <button onClick={() => publicar(item)} className="bg-emerald-700 text-white text-xs font-semibold rounded-lg px-3 py-2">
                Publicar
              </button>
            )}
            {item.status === 'publicado' && (
              <div className="space-y-2">
                <button onClick={() => liberar(item, 'instituto')} className="border border-emerald-700 text-emerald-800 text-xs font-semibold rounded-lg px-3 py-2">
                  Liberar para {item.instituto}
                </button>
                <div className="flex gap-2">
                  <select
                    value={alunoPorSimulado[item.id] || ''}
                    onChange={(e) => setAlunoPorSimulado((atual) => ({ ...atual, [item.id]: e.target.value }))}
                    className="flex-1 border border-stone-300 rounded-lg p-2 text-sm bg-white"
                  >
                    <option value="">Aluno de {item.instituto}...</option>
                    {alunosDoInstituto.map((aluno) => (
                      <option key={aluno.id} value={aluno.id}>{aluno.nome || aluno.email || aluno.id}</option>
                    ))}
                  </select>
                  <button onClick={() => liberar(item, 'aluno')} className="border border-stone-300 text-xs font-semibold rounded-lg px-3 py-2">
                    Liberar aluno
                  </button>
                </div>
                {alunosDoInstituto.length === 0 && (
                  <p className="text-xs text-amber-700">Nenhum aluno com instituto-alvo {item.instituto} cadastrado.</p>
                )}
              </div>
            )}
            {item.status === 'aguardando_prova' && (
              <p className="text-xs text-amber-700">Slot aguardando caderno/gabarito oficial. Não publicar ainda.</p>
            )}
          </article>
        );
      })}
    </div>
  );
}
