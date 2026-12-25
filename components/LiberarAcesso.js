'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const PLANOS = [
  { codigo: 'treino', nome: 'Treino' },
  { codigo: 'autonomo', nome: 'Autônomo' },
  { codigo: 'completo', nome: 'Completo' },
];

const STATUS_ENCERRADOS = ['cancelada', 'expirada', 'reembolsada'];

function dataCurta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('pt-BR');
}

function nomePlano(codigo) {
  return PLANOS.find((p) => p.codigo === codigo)?.nome || codigo || '—';
}

function rotuloAluno(aluno) {
  if (!aluno) return 'Sem conta vinculada';
  const nome = aluno.nome?.trim();
  const email = aluno.email?.trim();
  if (nome && email) return `${nome} — ${email}`;
  return nome || email || aluno.id;
}

export default function LiberarAcesso() {
  const [perfis, setPerfis] = useState([]);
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
  const [mostrarEncerradas, setMostrarEncerradas] = useState(false);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(null);
  const [excluindoId, setExcluindoId] = useState(null);
  const [emailCopiado, setEmailCopiado] = useState('');

  const alunos = useMemo(
    () => perfis.filter((p) => p.role !== 'professor' && p.role !== 'admin' && !p.is_professor),
    [perfis],
  );

  const perfilPorId = useMemo(
    () => new Map(perfis.map((p) => [p.id, p])),
    [perfis],
  );

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [{ data: listaPerfis, error: erroPerfis }, { data: mats, error: erroMats }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, nome, email, role, is_professor, ativo, instituto_alvo')
        .order('email'),
      supabase
        .from('matriculas')
        .select('id, user_id, plano_codigo, status, inicio_em, fim_em, email_comprador, origem, criado_em')
        .order('criado_em', { ascending: false })
        .limit(100),
    ]);
    if (erroPerfis || erroMats) {
      setErro((erroPerfis || erroMats).message);
    } else {
      setPerfis(listaPerfis || []);
      setMatriculas(mats || []);
    }
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  function periodo() {
    const agora = new Date();
    // Folga contra relógio do aparelho adiantado: meu_acesso() só enxerga
    // matrícula com inicio_em <= now() do banco. Começar alguns minutos
    // "no passado" evita liberação direta invisível por clock skew.
    const inicio = new Date(agora.getTime() - 10 * 60 * 1000);
    const fim = new Date(agora.getTime() + Number(dias) * 24 * 60 * 60 * 1000);
    return { inicio: inicio.toISOString(), fim: fim.toISOString() };
  }

  async function liberarParaAluno() {
    if (!alunoId) { setErro('Escolha o aluno pelo nome e e-mail.'); return; }
    const aluno = alunos.find((a) => a.id === alunoId);
    setSalvando(true); setErro(''); setSucesso(''); setCodigoGerado('');
    const { inicio, fim } = periodo();
    const { data: matriculaId, error } = await supabase.rpc('liberar_matricula_manual', {
      p_user_id: alunoId,
      p_plano_codigo: plano,
      p_inicio_em: inicio,
      p_fim_em: fim,
      p_observacoes: 'Liberação manual pela área do professor',
    });
    if (error) {
      setErro(`Não foi possível liberar diretamente: ${error.message}`);
      setSalvando(false);
      return;
    }

    // Confirma no banco o que foi gravado. Sem isso, a tela dizia "liberado"
    // mesmo quando a matrícula não estava ativa/vigente para aquele aluno.
    let confirmada = null;
    if (matriculaId) {
      const { data } = await supabase
        .from('matriculas')
        .select('id, user_id, plano_codigo, status, inicio_em, fim_em')
        .eq('id', matriculaId)
        .maybeSingle();
      confirmada = data || null;
    }
    await carregar();

    const email = aluno?.email || 'e-mail não cadastrado';
    if (confirmada && confirmada.user_id === alunoId && confirmada.status === 'ativa') {
      setSucesso(
        `Acesso ${nomePlano(confirmada.plano_codigo)} liberado diretamente para ${rotuloAluno(aluno)} ` +
        `(${email}), válido até ${dataCurta(confirmada.fim_em)}. ` +
        'O aluno entra sem código: se já estiver logado, toca em “Já fui liberado — verificar acesso”.',
      );
    } else {
      setErro(
        `A liberação retornou sem erro, mas não confirmei matrícula ativa para ${rotuloAluno(aluno)} (${email}). ` +
        'Confira em Matrículas recentes se ela aparece ativa para esse e-mail antes de usar código.',
      );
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

  function emailDaMatricula(m) {
    return perfilPorId.get(m.user_id)?.email || m.email_comprador || '';
  }

  async function copiarEmail(email) {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const campo = document.createElement('textarea');
      campo.value = email;
      document.body.appendChild(campo);
      campo.select();
      document.execCommand('copy');
      campo.remove();
    }
    setEmailCopiado(email);
    window.setTimeout(() => setEmailCopiado(''), 2500);
  }

  async function excluirMatriculaTeste(m) {
    setExcluindoId(m.id); setErro(''); setSucesso('');
    const email = emailDaMatricula(m);
    const { error } = await supabase.rpc('excluir_matricula_teste', {
      p_matricula_id: m.id,
    });

    if (!error) {
      setSucesso(
        `Matrícula de teste excluída: ${nomePlano(m.plano_codigo)} · ${m.status}` +
        `${email ? ` · ${email}` : ''}. Conta, perfil e respostas não foram apagados.`,
      );
      setConfirmandoExclusao(null);
      await carregar();
      setExcluindoId(null);
      return;
    }

    // Antes da migration 07, a RPC ainda não existe no banco real.
    // Fallback seguro: cancela a matrícula e ela some da lista padrão,
    // sem deixar acesso ativo fantasma e sem apagar conta/respostas.
    const rpcAusente = /excluir_matricula_teste|function.*does not exist|schema cache/i.test(error.message || '');
    if (rpcAusente) {
      const { error: erroCancelar } = await supabase.rpc('alterar_status_matricula', {
        p_matricula_id: m.id,
        p_status: 'cancelada',
      });
      if (!erroCancelar) {
        setSucesso(
          `Matrícula de teste cancelada e removida da lista: ${nomePlano(m.plano_codigo)}` +
          `${email ? ` · ${email}` : ''}. A exclusão definitiva entra com a migration 07; ` +
          'conta, perfil e respostas continuam intactos.',
        );
        setConfirmandoExclusao(null);
        await carregar();
        setExcluindoId(null);
        return;
      }
      setErro(`Não foi possível excluir/cancelar a matrícula de teste: ${erroCancelar.message}`);
    } else {
      setErro(`Não foi possível excluir a matrícula de teste: ${error.message}`);
    }
    setExcluindoId(null);
  }

  const matriculasVisiveis = useMemo(() => {
    const ordemStatus = { ativa: 0, pendente: 1, suspensa: 2, cancelada: 3, expirada: 4, reembolsada: 5 };
    return matriculas
      .filter((m) => mostrarEncerradas || !STATUS_ENCERRADOS.includes(m.status))
      .slice()
      .sort((a, b) => {
        const status = (ordemStatus[a.status] ?? 9) - (ordemStatus[b.status] ?? 9);
        if (status !== 0) return status;
        return new Date(b.criado_em) - new Date(a.criado_em);
      });
  }, [matriculas, mostrarEncerradas]);

  const repeticoes = useMemo(() => {
    const mapa = new Map();
    matriculasVisiveis.forEach((m) => {
      const chave = `${emailDaMatricula(m) || m.user_id || 'sem-conta'}|${m.plano_codigo}|${m.status}`;
      mapa.set(chave, (mapa.get(chave) || 0) + 1);
    });
    return mapa;
  }, [matriculasVisiveis, perfilPorId]);

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl p-5 space-y-5">
      <div>
        <h2 className="font-mono font-bold text-sm text-slate-900">Liberar acesso por plano</h2>
        <p className="text-xs text-stone-500 mt-1">
          Aluno já cadastrado entra direto, sem código. Código é só para compra sem conta ou resgate pelo aluno.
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
          Aluno já cadastrado (nome — e-mail)
          <select value={alunoId} onChange={(e) => setAlunoId(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900">
            <option value="">Escolher aluno pelo e-mail</option>
            {alunos.map((a) => <option key={a.id} value={a.id}>{rotuloAluno(a)}</option>)}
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
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-stone-500">Matrículas recentes</h3>
          <label className="text-xs text-stone-500 flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={mostrarEncerradas}
              onChange={(e) => setMostrarEncerradas(e.target.checked)}
            />
            Mostrar canceladas/expiradas
          </label>
        </div>
        {carregando && <p className="text-sm text-stone-500">Carregando...</p>}
        {!carregando && matriculasVisiveis.length === 0 && <p className="text-sm text-stone-500">Nenhuma matrícula nesta lista.</p>}
        <div className="space-y-2">
          {matriculasVisiveis.map((m) => {
            const aluno = perfilPorId.get(m.user_id);
            const email = emailDaMatricula(m);
            const chaveRepeticao = `${email || m.user_id || 'sem-conta'}|${m.plano_codigo}|${m.status}`;
            const totalRepetidas = repeticoes.get(chaveRepeticao) || 1;
            const confirmando = confirmandoExclusao === m.id;
            return (
              <div key={m.id} className="border border-stone-200 rounded-xl p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className="text-slate-900">{rotuloAluno(aluno)}</strong>
                  <span className="text-xs font-mono uppercase">{nomePlano(m.plano_codigo)} · {m.status}</span>
                </div>
                {email ? (
                  <p className="text-xs text-slate-700 mt-1 break-all">
                    E-mail cadastrado: <span className="font-mono">{email}</span>
                    {m.email_comprador && m.email_comprador !== email ? ` · comprador: ${m.email_comprador}` : ''}
                  </p>
                ) : (
                  <p className="text-xs text-stone-500 mt-1">Sem e-mail vinculado.</p>
                )}
                <p className="text-xs text-stone-500 mt-1">
                  {dataCurta(m.inicio_em)} até {dataCurta(m.fim_em)}
                  {aluno?.instituto_alvo ? ` · instituto-alvo: ${aluno.instituto_alvo}` : ''}
                  {totalRepetidas > 1 ? ` · ${totalRepetidas} registros iguais nesta lista` : ''}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {email && (
                    <>
                      <button onClick={() => copiarEmail(email)} className="text-xs border border-stone-300 rounded-lg px-2.5 py-1.5">
                        {emailCopiado === email ? 'E-mail copiado' : 'Copiar e-mail'}
                      </button>
                      <a href={`mailto:${email}`} className="text-xs border border-stone-300 rounded-lg px-2.5 py-1.5">
                        Enviar e-mail
                      </a>
                    </>
                  )}
                  {m.status === 'pendente' && (
                    <button onClick={() => gerarCodigo(m.id)} className="text-xs border border-stone-300 rounded-lg px-2.5 py-1.5">Gerar novo código</button>
                  )}
                  {m.status === 'ativa' && (
                    <button onClick={() => alterarStatus(m.id, 'suspensa')} className="text-xs border border-red-300 text-red-700 rounded-lg px-2.5 py-1.5">Suspender</button>
                  )}
                  {m.status === 'suspensa' && (
                    <button onClick={() => alterarStatus(m.id, 'ativa')} className="text-xs border border-emerald-300 text-emerald-700 rounded-lg px-2.5 py-1.5">Reativar</button>
                  )}
                  {!confirmando && (
                    <button
                      onClick={() => setConfirmandoExclusao(m.id)}
                      className="text-xs border border-red-300 text-red-700 rounded-lg px-2.5 py-1.5"
                    >
                      Excluir matrícula de teste
                    </button>
                  )}
                </div>
                {confirmando && (
                  <div className="mt-3 bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 space-y-2">
                    <p>
                      Excluir esta matrícula de teste? <strong>{rotuloAluno(aluno)}</strong>
                      {email ? <> · <span className="font-mono">{email}</span></> : ''}
                      {' '}· {nomePlano(m.plano_codigo)} · {m.status} · {dataCurta(m.inicio_em)} até {dataCurta(m.fim_em)}.
                    </p>
                    <p>
                      Isso remove/cancela só a matrícula e códigos ligados a ela.
                      Não apaga conta de login, perfil nem respostas do aluno.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => excluirMatriculaTeste(m)}
                        disabled={excluindoId === m.id}
                        className="bg-red-700 text-white rounded-lg px-3 py-1.5 font-semibold disabled:opacity-50"
                      >
                        {excluindoId === m.id ? 'Excluindo...' : 'Confirmar exclusão da matrícula'}
                      </button>
                      <button
                        onClick={() => setConfirmandoExclusao(null)}
                        disabled={excluindoId === m.id}
                        className="border border-stone-300 bg-white rounded-lg px-3 py-1.5 disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
