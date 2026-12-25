'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const PLANOS = [
  { codigo: 'treino', nome: 'Treino', simulado: false },
  { codigo: 'autonomo', nome: 'Autônomo', simulado: true },
  { codigo: 'completo', nome: 'Completo', simulado: true },
];

// Espelho da trava do banco (migration 11). Se o edital mudar, mudar os dois.
const SEM_PROVA = [
  'IF BAIANO', 'IFSERTAOPE', 'IFPB', 'IFPR', 'IFB',
  'IFPA', 'IFAM', 'IFRO', 'IFAC', 'IFAP',
];
const IFPE_CAMPUS_SEM_PROVA = ['barreiros', 'belo jardim', 'vitoria de santo antao'];
const CONFIRMAR = ['IFCE', 'IF GOIANO', 'IFNMG', 'IFRR', 'IFC'];

function normalizar(valor) {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

function semProvaConhecido(instituto, campus) {
  const inst = normalizar(instituto);
  if (SEM_PROVA.includes(inst)) return true;
  return inst === 'IFPE'
    && IFPE_CAMPUS_SEM_PROVA.includes(normalizar(campus).toLowerCase());
}

function rotuloAluno(aluno) {
  if (!aluno) return '';
  const nome = aluno.nome?.trim();
  const email = aluno.email?.trim();
  if (nome && email) return `${nome} — ${email}`;
  return nome || email || aluno.id;
}

function dataCurta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('pt-BR');
}

export default function LiberarTrilhaCompleta() {
  const [alunos, setAlunos] = useState([]);
  const [simulados, setSimulados] = useState([]);
  const [matriculasAtivas, setMatriculasAtivas] = useState([]);
  const [alunoId, setAlunoId] = useState('');
  const [plano, setPlano] = useState('completo');
  const [dias, setDias] = useState('84');
  const [instituto, setInstituto] = useState('');
  const [campus, setCampus] = useState('');
  const [situacao, setSituacao] = useState('com_prova');
  const [simuladoId, setSimuladoId] = useState('');
  const [publicarSimulado, setPublicarSimulado] = useState(false);
  const [confirmarSituacao, setConfirmarSituacao] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [confirmacao, setConfirmacao] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [perfis, sims, mats] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, nome, email, role, is_professor, instituto_alvo, campus_alvo, situacao_prova')
        .order('nome'),
      supabase
        .from('simulados')
        .select('id, instituto, titulo, semana, tipo, status, prova_codigo')
        .order('instituto')
        .order('semana'),
      supabase
        .from('matriculas')
        .select('id, user_id, plano_codigo, status, inicio_em, fim_em')
        .eq('status', 'ativa')
        .gt('fim_em', new Date().toISOString()),
    ]);

    // campus_alvo/situacao_prova só existem depois da migration 11; antes
    // dela a tela avisa em vez de quebrar os fluxos antigos da professora.
    if (perfis.error && /campus_alvo|situacao_prova|schema cache/i.test(perfis.error.message || '')) {
      const basico = await supabase
        .from('profiles')
        .select('id, nome, email, role, is_professor, instituto_alvo')
        .order('nome');
      setAlunos((basico.data || []).filter(
        (p) => p.role !== 'professor' && p.role !== 'admin' && !p.is_professor
      ));
      setErro('Migration 11 ainda não aplicada: a trilha completa só libera depois dela. Os fluxos antigos abaixo continuam valendo.');
    } else if (perfis.error) {
      setErro(perfis.error.message);
    } else {
      setAlunos((perfis.data || []).filter(
        (p) => p.role !== 'professor' && p.role !== 'admin' && !p.is_professor
      ));
    }

    if (sims.error) {
      setErro((atual) => atual || sims.error.message);
    } else {
      setSimulados(sims.data || []);
    }
    if (!mats.error) setMatriculasAtivas(mats.data || []);
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const aluno = alunos.find((a) => a.id === alunoId) || null;
  const planoInfo = PLANOS.find((p) => p.codigo === plano);
  const institutoNorm = normalizar(instituto);
  const conhecidoSemProva = semProvaConhecido(instituto, campus);
  const precisaConfirmar = situacao === 'confirmar' || CONFIRMAR.includes(institutoNorm);
  const exigeSimulado = situacao === 'com_prova' && planoInfo?.simulado;
  const simulado = simulados.find((s) => s.id === simuladoId) || null;
  const matriculaAtual = matriculasAtivas.find((m) => m.user_id === alunoId) || null;
  const conflitoPlano = Boolean(matriculaAtual && matriculaAtual.plano_codigo !== plano);

  const institutos = useMemo(() => {
    const daBase = simulados.map((s) => normalizar(s.instituto));
    return [...new Set([...daBase, ...SEM_PROVA, ...CONFIRMAR, 'IFBA', 'IFPE', 'IFRN'])].sort();
  }, [simulados]);

  const simuladosDoInstituto = useMemo(
    () => simulados.filter(
      (s) => normalizar(s.instituto) === institutoNorm
        && s.status !== 'arquivado'
        && s.status !== 'aguardando_prova'
    ),
    [simulados, institutoNorm]
  );

  useEffect(() => {
    if (!aluno) return;
    if (aluno.instituto_alvo) setInstituto(normalizar(aluno.instituto_alvo));
    if (aluno.campus_alvo) setCampus(aluno.campus_alvo);
    if (aluno.situacao_prova) setSituacao(aluno.situacao_prova);
  }, [alunoId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (conhecidoSemProva) {
      setSituacao('sem_prova');
      setSimuladoId('');
    }
  }, [conhecidoSemProva]);

  useEffect(() => {
    if (simulado && normalizar(simulado.instituto) !== institutoNorm) {
      setSimuladoId('');
    }
  }, [institutoNorm, simulado]);

  const checklist = [
    { ok: Boolean(aluno), texto: aluno ? `Aluno: ${rotuloAluno(aluno)}` : 'Escolher o aluno' },
    {
      ok: Boolean(planoInfo) && !conflitoPlano,
      texto: conflitoPlano
        ? `Aluno já tem ${matriculaAtual.plano_codigo} ativo — use upgrade, não duplique`
        : `Plano: ${planoInfo?.nome || '—'} por ${dias || '—'} dias`,
    },
    {
      ok: Boolean(institutoNorm),
      texto: institutoNorm
        ? `Instituto-alvo: ${institutoNorm}${campus.trim() ? ` · campus ${campus.trim()}` : ''}`
        : 'Informar instituto-alvo (e campus, quando houver)',
    },
    {
      ok: conhecidoSemProva ? situacao === 'sem_prova' : Boolean(situacao),
      texto: conhecidoSemProva
        ? 'Instituto/campus sem prova: sem simulado prometido'
        : `Situação de prova: ${situacao === 'com_prova' ? 'com prova' : situacao === 'sem_prova' ? 'sem prova' : 'a confirmar'}`,
    },
    {
      ok: !exigeSimulado || Boolean(simulado),
      texto: exigeSimulado
        ? (simulado
          ? `Simulado inicial: semana ${simulado.semana ?? '—'} · ${simulado.titulo} (${simulado.status})`
          : 'Escolher o simulado inicial/semana')
        : 'Sem simulado inicial neste desenho (plano ou situação)',
    },
    {
      ok: !simulado || simulado.status === 'publicado' || publicarSimulado,
      texto: simulado?.status === 'rascunho'
        ? 'Simulado em rascunho: publicar junto ou antes'
        : 'Simulado publicado ou publicação marcada',
    },
    {
      ok: !precisaConfirmar || confirmarSituacao || situacao === 'sem_prova',
      texto: precisaConfirmar
        ? 'Confirmar situação de prova deste instituto/campus'
        : 'Situação de prova sem confirmação extra',
    },
  ];
  const pronto = checklist.every((item) => item.ok) && !carregando && !salvando;

  async function liberar() {
    setErro('');
    setConfirmacao(null);
    if (!pronto) {
      setErro('Checklist incompleto: resolva os itens marcados antes de liberar.');
      return;
    }
    setSalvando(true);
    const { data, error } = await supabase.rpc('liberar_trilha_completa', {
      p_user_id: alunoId,
      p_plano_codigo: plano,
      p_dias: Number(dias),
      p_instituto: institutoNorm,
      p_campus: campus.trim() || null,
      p_situacao_prova: conhecidoSemProva ? 'sem_prova' : situacao,
      p_simulado_id: exigeSimulado ? simuladoId : null,
      p_semana: exigeSimulado ? (simulado?.semana ?? null) : null,
      p_publicar_simulado: publicarSimulado,
      p_confirmar_situacao: confirmarSituacao,
    });

    if (error) {
      const rpcAusente = /liberar_trilha_completa|function.*does not exist|schema cache/i
        .test(error.message || '');
      setErro(rpcAusente
        ? 'Migration 11 ainda não aplicada neste banco. Nada foi liberado pela metade.'
        : `Não foi possível liberar a trilha completa: ${error.message}`);
      setSalvando(false);
      return;
    }

    // Confirmação no banco, não só retorno da RPC: relê as três peças.
    const [perfil, matricula, liberacao] = await Promise.all([
      supabase.from('profiles')
        .select('instituto_alvo, campus_alvo, situacao_prova')
        .eq('id', alunoId).maybeSingle(),
      supabase.from('matriculas')
        .select('id, plano_codigo, status, fim_em')
        .eq('id', data.matricula_id).maybeSingle(),
      data.liberacao_id
        ? supabase.from('liberacoes_simulado')
          .select('id, simulado_id, user_id, expira_em')
          .eq('id', data.liberacao_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const confirmado = !perfil.error && !matricula.error && !liberacao.error
      && normalizar(perfil.data?.instituto_alvo) === institutoNorm
      && matricula.data?.status === 'ativa'
      && (!data.liberacao_id || liberacao.data?.user_id === alunoId);

    if (!confirmado) {
      setErro('A RPC retornou, mas não confirmei matrícula + instituto + liberação no banco. Não avise o aluno ainda; confira antes de repetir.');
      setSalvando(false);
      carregar();
      return;
    }

    setConfirmacao(data);
    setSalvando(false);
    carregar();
  }

  if (carregando) return <p className="text-sm text-stone-500">Carregando trilha completa...</p>;

  return (
    <div className="bg-white border-2 border-emerald-700 rounded-2xl p-5 space-y-4">
      <div>
        <h2 className="font-mono font-bold text-slate-900">Liberar trilha completa</h2>
        <p className="text-xs text-stone-500 mt-1">
          Um fluxo só: aluno + plano + instituto/campus + situação de prova +
          simulado inicial. Ou confirma tudo no banco, ou não grava nada.
        </p>
      </div>

      {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{erro}</p>}
      {confirmacao && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg p-3 space-y-1">
          <p className="font-semibold">Trilha liberada e confirmada no banco.</p>
          <p>
            {confirmacao.aluno_nome || confirmacao.aluno_email} · {confirmacao.plano_codigo}
            {' '}até {dataCurta(confirmacao.fim_em)} · {confirmacao.instituto_alvo}
            {confirmacao.campus_alvo ? `/${confirmacao.campus_alvo}` : ''}
          </p>
          <p>
            {confirmacao.simulado_id
              ? `Simulado semana ${confirmacao.simulado_semana ?? '—'} liberado até ${dataCurta(confirmacao.liberacao_expira_em)}.`
              : 'Sem simulado inicial, conforme plano/situação de prova.'}
            {confirmacao.matricula_reaproveitada ? ' Matrícula reaproveitada, sem duplicar.' : ''}
          </p>
          <p className="text-xs">Aluno deve tocar em “verificar acesso”/atualizar para enxergar.</p>
        </div>
      )}

      <label className="block text-sm">
        <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Aluno</span>
        <select value={alunoId} onChange={(e) => setAlunoId(e.target.value)}
          className="mt-1 w-full border border-stone-300 rounded-lg p-2 bg-white">
          <option value="">Escolher aluno...</option>
          {alunos.map((a) => (
            <option key={a.id} value={a.id}>{rotuloAluno(a)}</option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Plano</span>
          <select value={plano} onChange={(e) => setPlano(e.target.value)}
            className="mt-1 w-full border border-stone-300 rounded-lg p-2 bg-white">
            {PLANOS.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Dias</span>
          <input type="number" min="1" max="366" value={dias}
            onChange={(e) => setDias(e.target.value)}
            className="mt-1 w-full border border-stone-300 rounded-lg p-2" />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Instituto-alvo</span>
          <input list="institutos-trilha" value={instituto}
            onChange={(e) => setInstituto(e.target.value)}
            placeholder="Ex.: IFPE"
            className="mt-1 w-full border border-stone-300 rounded-lg p-2" />
          <datalist id="institutos-trilha">
            {institutos.map((inst) => <option key={inst} value={inst} />)}
          </datalist>
        </label>
        <label className="block text-sm">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Campus</span>
          <input value={campus} onChange={(e) => setCampus(e.target.value)}
            placeholder="Quando aplicável"
            className="mt-1 w-full border border-stone-300 rounded-lg p-2" />
        </label>
      </div>

      <label className="block text-sm">
        <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Situação de prova</span>
        <select value={conhecidoSemProva ? 'sem_prova' : situacao}
          disabled={conhecidoSemProva}
          onChange={(e) => setSituacao(e.target.value)}
          className="mt-1 w-full border border-stone-300 rounded-lg p-2 bg-white disabled:bg-stone-100">
          <option value="com_prova">Com prova</option>
          <option value="sem_prova">Sem prova (histórico/sorteio)</option>
          <option value="confirmar">A confirmar no edital</option>
        </select>
        {conhecidoSemProva && (
          <span className="text-xs text-amber-700">
            Instituto/campus conhecido sem prova: simulado bloqueado neste fluxo.
          </span>
        )}
      </label>

      {exigeSimulado && (
        <label className="block text-sm">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Simulado inicial / semana
          </span>
          <select value={simuladoId} onChange={(e) => setSimuladoId(e.target.value)}
            className="mt-1 w-full border border-stone-300 rounded-lg p-2 bg-white">
            <option value="">Escolher simulado de {institutoNorm || '...'}...</option>
            {simuladosDoInstituto.map((s) => (
              <option key={s.id} value={s.id}>
                Semana {s.semana ?? '—'} · {s.titulo} · {s.status}
              </option>
            ))}
          </select>
          {institutoNorm && simuladosDoInstituto.length === 0 && (
            <span className="text-xs text-amber-700">
              Nenhum simulado utilizável deste instituto. Não libere pela metade.
            </span>
          )}
        </label>
      )}

      {simulado?.status === 'rascunho' && (
        <label className="flex gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={publicarSimulado}
            onChange={(e) => setPublicarSimulado(e.target.checked)} />
          Publicar este simulado inicial junto com a liberação
        </label>
      )}

      {precisaConfirmar && situacao !== 'sem_prova' && (
        <label className="flex gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={confirmarSituacao}
            onChange={(e) => setConfirmarSituacao(e.target.checked)} />
          Confirmo que conferi a situação de prova deste instituto/campus
        </label>
      )}

      <div className="border border-stone-200 rounded-xl p-3">
        <p className="text-xs font-mono uppercase tracking-wider text-stone-500 mb-2">
          Checklist antes de liberar
        </p>
        <ul className="space-y-1 text-sm">
          {checklist.map((item) => (
            <li key={item.texto} className={item.ok ? 'text-emerald-800' : 'text-amber-700'}>
              {item.ok ? '✓' : '○'} {item.texto}
            </li>
          ))}
        </ul>
      </div>

      <button onClick={liberar} disabled={!pronto}
        className="w-full bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300">
        {salvando ? 'Liberando e confirmando...' : 'Liberar trilha completa'}
      </button>
    </div>
  );
}
