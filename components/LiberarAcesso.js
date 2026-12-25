'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const PLANOS = [
  { codigo: 'treino', nome: 'Treino' },
  { codigo: 'autonomo', nome: 'Autônomo' },
  { codigo: 'completo', nome: 'Completo' },
];

function dataCurta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('pt-BR');
}

export default function LiberarAcesso() {
  const [alunos, setAlunos] = useState([]);
  const [matriculas, setMatriculas] = useState([]);
  const [alunoId, setAlunoId] = useState('');
  const [plano, setPlano] = useState('autonomo');
  const [dias, setDias] = useState('84');
  const [emailComprador, setEmailComprador] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [codigoGerado, setCodigoGerado] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [{ data: perfis, error: erroPerfis }, { data: mats, error: erroMats }] = await Promise.all([
      supabase.from('profiles').select('id, nome, email, role, is_professor, ativo').order('nome'),
      supabase
        .from('matriculas')
        .select('id, user_id, plano_codigo, status, inicio_em, fim_em, email_comprador, criado_em')
        .order('criado_em', { ascending: false })
        .limit(100),
    ]);
    if (erroPerfis || erroMats) {
      setErro((erroPerfis || erroMats).message);
    } else {
      setAlunos((perfis || []).filter((p) => p.role !== 'professor' && p.role !== 'admin' && !p.is_professor));
      setMatriculas(mats || []);
    }
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  function periodo() {
    const inicio = new Date();
    const fim = new Date(inicio.getTime() + Number(dias) * 24 * 60 * 60 * 1000);
    return { inicio: inicio.toISOString(), fim: fim.toISOString() };
  }

  async function liberarParaAluno() {
    if (!alunoId) { setErro('Escolha o aluno.'); return; }
    setSalvando(true); setErro(''); setSucesso(''); setCodigoGerado('');
    const { inicio, fim } = periodo();
    const { error } = await supabase.rpc('liberar_matricula_manual', {
      p_user_id: alunoId,
      p_plano_codigo: plano,
      p_inicio_em: inicio,
      p_fim_em: fim,
      p_observacoes: 'Liberação manual pela área do professor',
    });
    if (error) {
      setErro(`Não foi possível liberar diretamente: ${error.message}`);
    } else {
      const aluno = alunos.find((a) => a.id === alunoId);
      const nomePlano = PLANOS.find((p) => p.codigo === plano)?.nome || plano;
      setSucesso(`Acesso ${nomePlano} liberado para ${aluno?.nome || aluno?.email || 'o aluno escolhido'}. Se ele já estiver logado, peça para tocar em “Já fui liberado — verificar acesso” ou atualizar a página.`);
      await carregar();
    }
    setSalvando(false);
  }

  async function criarCodigoSemConta() {
    setSalvando(true); setErro(''); setSucesso(''); setCodigoGerado('');
    const { inicio, fim } = periodo();
    const { data: matricula, error } = await supabase
      .from('matriculas')
      .insert({
        plano_codigo: plano,
        status: 'pendente',
        inicio_em: inicio,
        fim_em: fim,
        origem: 'manual',
        email_comprador: emailComprador.trim() || null,
        observacoes: 'Matrícula pendente para resgate por código',
      })
      .select('id')
      .single();
    if (error) { setErro(error.message); setSalvando(false); return; }

    const { data: codigo, error: erroCodigo } = await supabase.rpc('gerar_codigo_ativacao', {
      p_matricula_id: matricula.id,
    });
    if (erroCodigo) setErro(erroCodigo.message);
    else {
      setCodigoGerado(codigo);
      setSucesso('Código criado. Envie ao aluno; ele resgata na tela de acesso aguardando liberação.');
      await carregar();
    }
    setSalvando(false);
  }

  async function gerarCodigo(matriculaId) {
    setErro(''); setSucesso(''); setCodigoGerado('');
    const { data: codigo, error } = await supabase.rpc('gerar_codigo_ativacao', {
      p_matricula_id: matriculaId,
    });
    if (error) setErro(error.message);
    else setCodigoGerado(codigo);
  }

  async function alterarStatus(matriculaId, status) {
    setErro(''); setSucesso('');
    const { error } = await supabase.rpc('alterar_status_matricula', {
      p_matricula_id: matriculaId,
      p_status: status,
    });
    if (error) setErro(error.message);
    else { setSucesso(`Matrícula marcada como ${status}.`); await carregar(); }
  }

  const nomeAluno = (id) => {
    const aluno = alunos.find((a) => a.id === id);
    return aluno ? (aluno.nome || aluno.email || aluno.id) : 'Sem conta vinculada';
  };

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="font-mono font-bold text-sm text-slate-900">Liberar acesso por plano</h2>
        <p className="text-xs text-stone-500 mt-1">
          A matrícula é a fonte da verdade: plano, início e fim. Não use ativação manual sem prazo.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-xs text-stone-500">
          Plano
          <select value={plano} onChange={(e) => setPlano(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900">
            {PLANOS.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
          </select>
        </label>
        <label className="text-xs text-stone-500">
          Duração
          <select value={dias} onChange={(e) => setDias(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900">
            <option value="30">30 dias</option>
            <option value="84">12 semanas</option>
            <option value="90">90 dias</option>
          </select>
        </label>
        <label className="text-xs text-stone-500">
          Aluno já cadastrado
          <select value={alunoId} onChange={(e) => setAlunoId(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900">
            <option value="">Escolher aluno</option>
            {alunos.map((a) => <option key={a.id} value={a.id}>{a.nome || a.email || a.id}</option>)}
          </select>
        </label>
      </div>

      <button onClick={liberarParaAluno} disabled={salvando || carregando} className="w-full bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300">
        {salvando ? 'Salvando...' : 'Liberar para aluno escolhido'}
      </button>

      <div className="border-t border-stone-200 pt-4 space-y-2">
        <p className="text-xs text-stone-500">
          Compra feita por pai/mãe ou aluno ainda sem conta: crie um código de uso único.
        </p>
        <input
          value={emailComprador}
          onChange={(e) => setEmailComprador(e.target.value)}
          placeholder="E-mail do comprador (opcional)"
          className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm"
        />
        <button onClick={criarCodigoSemConta} disabled={salvando} className="w-full border-2 border-slate-900 font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:opacity-50">
          Criar código de ativação
        </button>
        {codigoGerado && (
          <p className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-center font-mono font-bold text-emerald-800 break-all">
            {codigoGerado}
          </p>
        )}
      </div>

      {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">{erro}</div>}
      {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-700">{sucesso}</div>}

      <div className="border-t border-stone-200 pt-4">
        <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-stone-500 mb-2">Matrículas recentes</h3>
        {carregando && <p className="text-sm text-stone-500">Carregando...</p>}
        {!carregando && matriculas.length === 0 && <p className="text-sm text-stone-500">Nenhuma matrícula ainda.</p>}
        <div className="space-y-2">
          {matriculas.map((m) => (
            <div key={m.id} className="border border-stone-200 rounded-xl p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="text-slate-900">{nomeAluno(m.user_id)}</strong>
                <span className="text-xs font-mono uppercase">{m.plano_codigo} · {m.status}</span>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                {dataCurta(m.inicio_em)} até {dataCurta(m.fim_em)}
                {m.email_comprador ? ` · comprador: ${m.email_comprador}` : ''}
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {m.status === 'pendente' && (
                  <button onClick={() => gerarCodigo(m.id)} className="text-xs border border-stone-300 rounded-lg px-2.5 py-1.5">Gerar novo código</button>
                )}
                {m.status === 'ativa' && (
                  <button onClick={() => alterarStatus(m.id, 'suspensa')} className="text-xs border border-red-300 text-red-700 rounded-lg px-2.5 py-1.5">Suspender</button>
                )}
                {m.status === 'suspensa' && (
                  <button onClick={() => alterarStatus(m.id, 'ativa')} className="text-xs border border-emerald-300 text-emerald-700 rounded-lg px-2.5 py-1.5">Reativar</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
