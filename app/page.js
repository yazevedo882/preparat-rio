'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from './AuthProvider';
import { apiFetch } from '../lib/apiFetch';
import Header from '../components/Header';
import Espaco, { gravar } from '../components/Espaco';
import { gerarPdfQuestoes } from '../lib/gerarPdf';
import { ehEquipe, temRecurso } from '../lib/acesso';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const LABEL_PADRAO = {
  contexto_cotidiano: 'Contextualização cotidiana',
  leitura_grafico: 'Gráfico/tabela',
  julgamento_itens: 'Itens I/II/III',
  texto_apoio: 'Texto de apoio',
  classificacao_comparacao: 'Classificação',
  teoria_aplicacao: 'Teoria + aplicação',
};

const FILTROS_INICIAIS = {
  instituto: 'Todos',
  ano: 'Todos',
  disciplina: 'Todos',
  assunto: 'Todos',
  padrao: 'Todos',
  dificuldade: 'Todos',
};

const ROTULOS_FILTRO = {
  instituto: 'Instituto',
  ano: 'Ano',
  disciplina: 'Disciplina',
  assunto: 'Assunto',
  padrao: 'Padrão',
  dificuldade: 'Dificuldade',
};

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, ' ');
}

function rotuloPadrao(valor) {
  const normalizado = normalizarTexto(valor);
  if (normalizado.includes('contextual') || normalizado === 'contexto cotidiano') {
    return 'Contextualização cotidiana';
  }
  if (normalizado.includes('grafico') || normalizado.includes('tabela')) return 'Gráfico/tabela';
  if (normalizado.includes('julgamento') || normalizado.includes('itens')) return 'Itens I/II/III';
  if (normalizado.includes('texto de apoio') || normalizado.includes('interpretacao')) {
    return 'Texto de apoio';
  }
  return LABEL_PADRAO[valor] || valor;
}

function opcoesUnicas(valores, rotuloFn = (valor) => valor) {
  const mapa = new Map();
  valores.filter(Boolean).forEach((valor) => {
    const chave = normalizarTexto(rotuloFn(valor));
    if (!mapa.has(chave)) mapa.set(chave, valor);
  });
  return [...mapa.values()];
}

function mesmoValor(a, b, rotuloFn) {
  const valorA = rotuloFn ? rotuloFn(a) : a;
  const valorB = rotuloFn ? rotuloFn(b) : b;
  return normalizarTexto(valorA) === normalizarTexto(valorB);
}

function Select({ label, opcoes, valor, onChange, labelFn }) {
  const ativo = valor !== 'Todos';
  return (
    <label className={`block min-w-0 rounded-xl border px-3.5 py-2.5 transition-colors focus-within:border-emerald-700 ${ativo ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-stone-200 hover:border-stone-300'}`}>
      <span className="block text-xs text-stone-500">{label}</span>
      <select value={valor} onChange={onChange} className="w-full bg-transparent text-sm font-medium text-slate-900 cursor-pointer">
        {opcoes.map((o) => (
          <option key={o} value={o}>{labelFn ? labelFn(o) : o}</option>
        ))}
      </select>
    </label>
  );
}

// A IA pode usar **negrito** e *itálico*; renderiza sem mostrar os asteriscos.
function renderizarTextoFormatado(texto) {
  return String(texto || '').split(/\n{2,}/).map((paragrafo, pi) => (
    <p key={pi} className={pi > 0 ? 'mt-2' : undefined}>
      {paragrafo.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((parte, i) => {
        if (parte.startsWith('**') && parte.endsWith('**')) return <strong key={i}>{parte.slice(2, -2)}</strong>;
        if (parte.startsWith('*') && parte.endsWith('*')) return <em key={i}>{parte.slice(1, -1)}</em>;
        if (parte.startsWith('`') && parte.endsWith('`')) return <code key={i}>{parte.slice(1, -1)}</code>;
        return parte;
      })}
    </p>
  ));
}

export default function Home() {
  const { user, profile, acesso, loading, recarregarAcesso } = useAuth();
  const router = useRouter();
  const [questoes, setQuestoes] = useState([]);
  const [tela, setTela] = useState('carregando'); // carregando | inativo | erro | filtros | provas-lista | quiz | resultado
  const [erroMsg, setErroMsg] = useState('');

  // Aba "Provas": lista de provas oficiais e qual está em andamento
  const [provas, setProvas] = useState([]);
  const [provaAtual, setProvaAtual] = useState(null);
  const [origemLista, setOrigemLista] = useState('filtro'); // 'filtro' | 'prova'

  const [filtros, setFiltros] = useState(FILTROS_INICIAIS);
  const [quantidadeLista, setQuantidadeLista] = useState('20');
  const [lista, setLista] = useState([]);
  const [indice, setIndice] = useState(0);
  const [selecionada, setSelecionada] = useState(null);
  const [respondida, setRespondida] = useState(false);
  const [explicacao, setExplicacao] = useState('');
  const [carregandoExplicacao, setCarregandoExplicacao] = useState(false);
  const [respostas, setRespostas] = useState([]);
  const [comGabarito, setComGabarito] = useState(true);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [erroPdf, setErroPdf] = useState('');
  const [avancados, setAvancados] = useState(false);
  const [resultadoAtual, setResultadoAtual] = useState(null);
  const [respondendo, setRespondendo] = useState(false);
  const [erroResposta, setErroResposta] = useState('');
  const [codigoAtivacao, setCodigoAtivacao] = useState('');
  const [ativando, setAtivando] = useState(false);
  const [verificandoAcesso, setVerificandoAcesso] = useState(false);
  const [erroAtivacao, setErroAtivacao] = useState('');

  const equipe = ehEquipe(acesso, profile);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/login');
      return;
    }

    if (!temRecurso(acesso, 'treino', profile)) {
      setTela('inativo');
      return;
    }

    async function carregar() {
      const todas = [];
      const tamanhoPagina = 200;
      for (let offset = 0; ; offset += tamanhoPagina) {
        const { data, error } = await supabase.rpc('listar_questoes_sem_gabarito', {
          p_limite: tamanhoPagina,
          p_offset: offset,
        });
        if (error) {
          // Preview antes da migration 03: a RPC antiga ainda não conhece p_offset.
          // Usa a assinatura anterior só para não travar a revisão do PR.
          if (offset === 0 && /p_offset|function.*listar_questoes_sem_gabarito/i.test(error.message || '')) {
            const antiga = await supabase.rpc('listar_questoes_sem_gabarito', { p_limite: tamanhoPagina });
            if (!antiga.error) {
              todas.push(...(antiga.data || []));
              break;
            }
          }
          setErroMsg(error.message);
          setTela('erro');
          return;
        }
        todas.push(...(data || []));
        if (!data || data.length < tamanhoPagina) break;
      }
      setQuestoes(todas);

      // Carrega provas oficiais que já têm questões vinculadas via prova_questoes
      const { data: provasData } = await supabase
        .from('provas')
        .select('*, prova_questoes(count)')
        .order('ano', { ascending: false });
      setProvas(
        (provasData || [])
          .map((p) => ({ ...p, total: p.prova_questoes?.[0]?.count || 0 }))
          .filter((p) => p.total > 0)
      );

      setTela('filtros');
    }
    carregar();
  }, [user, profile, acesso, loading]);

  // Guarda o ponto da lista para o aluno retomar depois
  useEffect(() => {
    if (!user || (tela !== 'quiz' && tela !== 'resultado')) return;
    const proximo = respostas.length;
    const acabou = tela === 'resultado' || proximo >= lista.length;
    gravar(`qif-continuar-${user.id}`, acabou ? null : {
      ids: lista.map((q) => q.id),
      indice: proximo,
      respostas,
      origem: origemLista,
      prova: origemLista === 'prova' ? provaAtual : null,
      nome: origemLista === 'prova' ? provaAtual?.titulo : 'Lista personalizada',
    });
  }, [tela, respostas, lista]);

  function retomar(salva) {
    const itens = salva.ids.map((id) => questoes.find((q) => q.id === id));
    if (itens.some((q) => !q)) {
      gravar(`qif-continuar-${user.id}`, null);
      return montarLista();
    }
    setLista(itens);
    setIndice(salva.indice);
    setRespostas(salva.respostas);
    setSelecionada(null);
    setRespondida(false);
    setExplicacao('');
    setResultadoAtual(null);
    setProvaAtual(salva.prova);
    setOrigemLista(salva.origem);
    setTela('quiz');
  }

  const institutos = ['Todos', ...opcoesUnicas(questoes.map((q) => q.instituto))];
  const anos = ['Todos', ...new Set(questoes.map((q) => q.ano).filter(Boolean))].sort((a, b) =>
    a === 'Todos' ? -1 : b === 'Todos' ? 1 : a - b
  );
  const disciplinas = ['Todos', ...opcoesUnicas(questoes.map((q) => q.disciplina))];
  const assuntos = ['Todos', ...opcoesUnicas(
    questoes
      .filter((q) => filtros.disciplina === 'Todos' || mesmoValor(q.disciplina, filtros.disciplina))
      .map((q) => q.assunto)
  )];

  // Padrões e dificuldades: só mostra opções que existem no banco, sem duplicar grafias equivalentes.
  const padroesExistentes = ['Todos', ...opcoesUnicas(questoes.map((q) => q.padrao), rotuloPadrao)];
  const dificuldadesExistentes = ['Todos', ...(['Fácil', 'Médio', 'Difícil'].filter((d) =>
    questoes.some((q) => q.dificuldade === d)
  ))];

  const encontradas = questoes.filter((q) =>
    (filtros.instituto === 'Todos' || mesmoValor(q.instituto, filtros.instituto)) &&
    (filtros.ano === 'Todos' || q.ano === Number(filtros.ano)) &&
    (filtros.disciplina === 'Todos' || mesmoValor(q.disciplina, filtros.disciplina)) &&
    (filtros.assunto === 'Todos' || mesmoValor(q.assunto, filtros.assunto)) &&
    (filtros.padrao === 'Todos' || mesmoValor(q.padrao, filtros.padrao, rotuloPadrao)) &&
    (filtros.dificuldade === 'Todos' || mesmoValor(q.dificuldade, filtros.dificuldade))
  );

  const totalLista = quantidadeLista === 'todas'
    ? encontradas.length
    : Math.min(Number(quantidadeLista), encontradas.length);
  const filtrosAtivos = Object.entries(filtros).filter(([, valor]) => valor !== 'Todos');

  function atualizarFiltro(campo, valor) {
    if (campo === 'disciplina') {
      setFiltros((f) => ({ ...f, disciplina: valor, assunto: 'Todos' }));
    } else {
      setFiltros((f) => ({ ...f, [campo]: valor }));
    }
  }

  function limparFiltros() {
    setFiltros(FILTROS_INICIAIS);
  }

  function montarLista() {
    setLista(encontradas.slice(0, totalLista));
    setIndice(0);
    setRespostas([]);
    setSelecionada(null);
    setRespondida(false);
    setExplicacao('');
    setResultadoAtual(null);
    setErroResposta('');
    setOrigemLista('filtro');
    setTela('quiz');
  }

  // Carrega todas as questões de uma prova oficial, na ordem original,
  // via a tabela de vínculo prova_questoes (que guarda prova_id + questao_id + numero)
  async function iniciarProva(prova) {
    const { data, error } = await supabase
      .from('prova_questoes')
      .select('numero, questao_id')
      .eq('prova_id', prova.id)
      .order('numero', { ascending: true });

    if (error || !data?.length) return;

    const porId = new Map(questoes.map((q) => [q.id, q]));
    const questoesDaProva = data.map((linha) => porId.get(linha.questao_id)).filter(Boolean);
    if (!questoesDaProva.length) return;

    setProvaAtual(prova);
    setLista(questoesDaProva);
    setIndice(0);
    setRespostas([]);
    setSelecionada(null);
    setRespondida(false);
    setExplicacao('');
    setResultadoAtual(null);
    setErroResposta('');
    setOrigemLista('prova');
    setTela('quiz');
  }

  async function baixarPdf() {
    if (encontradas.length === 0) return;
    setGerandoPdf(true);
    setErroPdf('');
    try {
      const querGabarito = comGabarito && ehEquipe(acesso, profile);
      let questoesPdf = encontradas;
      if (querGabarito) {
        // A listagem do aluno não traz gabarito. Para o PDF da professora,
        // busca só as respostas das questões selecionadas, via RPC de equipe.
        const { data, error } = await supabase.rpc('gabarito_questoes_equipe', {
          p_ids: encontradas.map((q) => q.id),
        });
        if (error) throw error;
        const gabarito = new Map((data || []).map((linha) => [linha.id, linha.correta]));
        questoesPdf = encontradas.map((q) => ({ ...q, correta: gabarito.get(q.id) }));
        if (questoesPdf.some((q) => !q.correta)) {
          throw new Error('Não foi possível carregar o gabarito de todas as questões do PDF.');
        }
      }
      await gerarPdfQuestoes(questoesPdf, querGabarito);
    } catch (e) {
      setErroPdf(e?.message || 'Não foi possível gerar o PDF agora.');
    }
    setGerandoPdf(false);
  }

  async function responder() {
    if (respondida || respondendo || !selecionada) return;
    const letra = selecionada;
    const q = lista[indice];
    setRespondendo(true);
    setErroResposta('');
    try {
      const { data, error } = await supabase.rpc('responder_questao_treino', {
        p_questao_id: q.id,
        p_resposta: letra,
      });
      if (error) throw error;
      const resultado = Array.isArray(data) ? data[0] : data;
      if (!resultado) throw new Error('Resposta não registrada.');

      setResultadoAtual(resultado);
      setRespondida(true);
      setRespostas((r) => [...r, { acertou: resultado.acertou, assunto: q.assunto, disciplina: q.disciplina }]);

      if (resultado.explicacao) {
        setExplicacao(resultado.explicacao);
      } else {
        setCarregandoExplicacao(true);
        try {
          const resp = await apiFetch('/api/explicacao', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questao_id: q.id }),
          });
          const dados = await resp.json();
          setExplicacao(dados.explicacao || 'Não foi possível gerar a explicação agora.');
        } catch (e) {
          setExplicacao('Não foi possível gerar a explicação agora.');
        }
        setCarregandoExplicacao(false);
      }
    } catch (e) {
      // Não marca como erro do aluno: a resposta nem foi registrada.
      // Mantém a questão aberta para tentar de novo e mostra o detalhe técnico.
      setErroResposta(e?.message || 'Não foi possível registrar sua resposta agora.');
      setRespondida(false);
      setResultadoAtual(null);
    }
    setRespondendo(false);
  }

  function proxima() {
    setSelecionada(null);
    setRespondida(false);
    setExplicacao('');
    setResultadoAtual(null);
    setErroResposta('');
    if (indice + 1 < lista.length) {
      setIndice((i) => i + 1);
    } else {
      setTela('resultado');
    }
  }

  function resumoPorAssunto() {
    const grupos = {};
    respostas.forEach((r) => {
      if (!grupos[r.assunto]) grupos[r.assunto] = { acertos: 0, total: 0 };
      grupos[r.assunto].total += 1;
      if (r.acertou) grupos[r.assunto].acertos += 1;
    });
    return grupos;
  }

  if (tela === 'carregando') {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="w-full max-w-lg space-y-3" aria-label="Carregando banco de questões">
          <div className="skeleton h-8 w-2/3" /><div className="skeleton h-40" /><div className="skeleton h-24" />
        </div>
      </div>
    );
  }

  if (tela === 'inativo') {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-5 max-w-md text-center">
          <p className="text-sm uppercase tracking-wider text-stone-400 mb-2">Acesso aguardando liberação</p>
          <p className="text-sm text-stone-700 mb-4">
            Sua conta ainda não tem um plano ativo nesta sessão. Se a professora já liberou seu acesso, verifique novamente. Se você recebeu um código de ativação, digite abaixo.
          </p>
          {(user?.email || profile?.email) && (
            <p className="text-xs text-stone-500 mb-4 break-all">
              Conta logada: <span className="font-mono text-slate-900">{user?.email || profile?.email}</span>
            </p>
          )}
          <button
            type="button"
            disabled={verificandoAcesso}
            onClick={async () => {
              setVerificandoAcesso(true);
              setErroAtivacao('');
              const acessoAtual = await recarregarAcesso();
              if (temRecurso(acessoAtual, 'treino', profile)) {
                window.location.reload();
                return;
              }
              setErroAtivacao('Ainda não encontrei plano ativo para esta conta. Confira se a liberação foi feita para este e-mail.');
              setVerificandoAcesso(false);
            }}
            className="w-full border-2 border-emerald-700 text-emerald-800 text-sm font-semibold py-2.5 rounded-lg disabled:opacity-50 mb-4"
          >
            {verificandoAcesso ? 'Verificando...' : 'Já fui liberado — verificar acesso'}
          </button>
          <form
            className="space-y-2 mb-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setAtivando(true);
              setErroAtivacao('');
              const { error } = await supabase.rpc('resgatar_codigo_ativacao', { p_codigo: codigoAtivacao });
              if (error) {
                setErroAtivacao(error.message || 'Código inválido ou já utilizado.');
                setAtivando(false);
                return;
              }
              await recarregarAcesso();
              window.location.reload();
            }}
          >
            <input
              value={codigoAtivacao}
              onChange={(e) => setCodigoAtivacao(e.target.value)}
              placeholder="Código de ativação"
              className="w-full border border-stone-300 rounded-lg px-3 py-2.5 text-sm text-center uppercase"
            />
            {erroAtivacao && <p className="text-xs text-red-600">{erroAtivacao}</p>}
            <button disabled={ativando || !codigoAtivacao.trim()} className="w-full bg-emerald-700 text-white text-sm font-semibold py-2.5 rounded-lg disabled:bg-stone-300">
              {ativando ? 'Ativando...' : 'Ativar acesso'}
            </button>
          </form>
          <button
            onClick={async () => { await supabase.auth.signOut(); router.replace('/login'); }}
            className="text-xs underline text-stone-400"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  if (tela === 'erro') {
    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="bg-white border-2 border-red-500 rounded-2xl p-5 max-w-md text-sm text-red-700">
          Não foi possível carregar as questões agora. Confira sua conexão e tente novamente.
          {erroMsg && <span className="block mt-2 text-xs break-words">Detalhe: {erroMsg}</span>}
          <button
            onClick={() => window.location.reload()}
            className="mt-4 w-full bg-emerald-700 text-white text-sm font-semibold py-3 rounded-lg"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        {(tela === 'filtros' || tela === 'provas-lista') && (
          <>
            {!equipe && <nav className="flex gap-1.5 mb-5">
              {[['filtros', 'Questões'], ['provas-lista', 'Provas']].map(([id, nome]) => (
                <button
                  key={id}
                  onClick={() => setTela(id)}
                  className={`px-4 py-2 rounded-full text-sm ${tela === id ? 'bg-[#E6ECE8] text-emerald-700 font-semibold' : 'text-stone-500 font-medium hover:bg-stone-100'}`}
                >
                  {nome}
                </button>
              ))}
            </nav>}
            {tela === 'filtros' && (
              <section className="rounded-2xl bg-emerald-50 border border-[#E4E8E1] p-6 sm:p-10 mb-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-600 mb-2">{equipe ? 'Área do professor · Banco de questões' : 'Banco de questões · Institutos Federais'}</p>
                <h1 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-[#162921] mb-2">{equipe ? 'Banco e PDF com gabarito.' : 'Pratique com mais clareza.'}</h1>
                <p className="text-sm text-stone-600">{equipe ? 'Filtre o banco e baixe o PDF da equipe. Treino, provas e simulados são da área do aluno.' : 'Escolha os filtros abaixo e gere sua lista de treino.'}</p>
              </section>
            )}
          </>
        )}

        {tela === 'provas-lista' && !equipe && (
          <div className="card">
            <p className="text-sm text-stone-600 mb-4">Escolha uma prova cadastrada para resolver na ordem original. Confira a disciplina e o total de questões antes de começar.</p>
            {provas.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-sm font-bold text-slate-900 mb-2">Nenhuma prova completa por aqui ainda</p>
                <p className="text-sm text-stone-500 mb-4">Enquanto novas provas são cadastradas, você pode treinar com questões filtradas por disciplina e assunto.</p>
                <button onClick={() => setTela('filtros')} className="bg-emerald-700 text-white text-sm font-semibold py-3 px-5 rounded-lg">
                  Treinar questões
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {provas.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => iniciarProva(p)}
                    className="w-full text-left border border-stone-200 rounded-xl p-3 hover:bg-stone-50 transition"
                  >
                    <p className="text-sm font-bold text-slate-900">{p.titulo}</p>
                    <p className="text-xs text-stone-400 mt-1">
                      {p.instituto} · {p.ano} · {p.disciplina} · {p.total} questõe{p.total === 1 ? '' : 's'}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {tela === 'filtros' && (
          <div className="card">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-semibold">Filtrar questões</h2>
                <p className="text-xs text-stone-500">Configure sua lista de estudos</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <Select label="Instituto" opcoes={institutos} valor={filtros.instituto} onChange={(e) => atualizarFiltro('instituto', e.target.value)} />
              <Select label="Ano" opcoes={anos.map(String)} valor={String(filtros.ano)} onChange={(e) => atualizarFiltro('ano', e.target.value)} />
              <Select label="Disciplina" opcoes={disciplinas} valor={filtros.disciplina} onChange={(e) => atualizarFiltro('disciplina', e.target.value)} />
              <Select label="Assunto" opcoes={assuntos} valor={filtros.assunto} onChange={(e) => atualizarFiltro('assunto', e.target.value)} />
            </div>

            {dificuldadesExistentes.length > 1 && (
              <div className="mb-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-2">Dificuldade</p>
                <div className="flex flex-wrap gap-2">
                  {dificuldadesExistentes.map((d) => (
                    <button
                      key={d}
                      onClick={() => atualizarFiltro('dificuldade', d)}
                      aria-pressed={filtros.dificuldade === d}
                      className={`px-4 py-1.5 rounded-full text-xs font-medium border ${filtros.dificuldade === d ? 'bg-emerald-700 border-emerald-700 text-white' : 'border-stone-200 text-stone-700 hover:border-stone-300'}`}
                    >
                      {d === 'Todos' ? 'Todas' : d}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {padroesExistentes.length > 1 && (
              <div className="mb-4">
                <button onClick={() => setAvancados(!avancados)} aria-expanded={avancados} className="text-xs font-medium text-stone-600 py-1">
                  {avancados ? '▴' : '▾'} Filtros avançados (padrão da questão)
                </button>
                {avancados && (
                  <div className="mt-2">
                    <Select
                      label="Padrão"
                      opcoes={padroesExistentes}
                      valor={filtros.padrao}
                      onChange={(e) => atualizarFiltro('padrao', e.target.value)}
                      labelFn={(v) => v === 'Todos' ? 'Todos' : rotuloPadrao(v)}
                    />
                  </div>
                )}
              </div>
            )}

            {filtrosAtivos.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-4">
                {filtrosAtivos.map(([campo, valor]) => (
                  <button
                    key={campo}
                    onClick={() => atualizarFiltro(campo, 'Todos')}
                    className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full px-3 py-1.5"
                    aria-label={`Remover filtro ${ROTULOS_FILTRO[campo]}`}
                  >
                    {ROTULOS_FILTRO[campo]}: {campo === 'padrao' ? rotuloPadrao(valor) : valor} ×
                  </button>
                ))}
                <button onClick={limparFiltros} className="text-xs underline text-stone-500 px-1">Limpar filtros</button>
              </div>
            )}

            <div className="border-t border-stone-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <span className="text-xs text-stone-500">
                  <strong className="text-slate-900">{encontradas.length}</strong> de {questoes.length} questões encontradas
                </span>
                {!equipe && <span className="text-xs text-stone-500">Quantidade na lista</span>}
              </div>
              {!equipe && <div className="grid grid-cols-4 gap-2 mb-3" role="group" aria-label="Quantidade de questões na lista">
                {[['10', '10'], ['20', '20'], ['30', '30'], ['todas', encontradas.length ? `Todas (${encontradas.length})` : 'Todas']].map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setQuantidadeLista(valor)}
                    aria-pressed={quantidadeLista === valor}
                    className={`py-2.5 rounded-xl border text-sm font-semibold transition ${quantidadeLista === valor ? 'bg-emerald-700 border-emerald-700 text-white' : 'border-stone-300 text-stone-700 hover:border-emerald-600'}`}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>}
              {!equipe && <button
                onClick={montarLista}
                disabled={totalLista === 0}
                className="w-full bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-3.5 rounded-xl shadow-sm disabled:bg-stone-300 disabled:text-stone-500 mb-3"
              >
                {totalLista > 0 ? `Gerar lista com ${totalLista} questõe${totalLista === 1 ? '' : 's'} →` : 'Nenhuma questão encontrada'}
              </button>}
              {quantidadeLista !== 'todas' && encontradas.length > 0 && encontradas.length < Number(quantidadeLista) && (
                <p className="text-xs text-stone-500 mb-3">Só há {encontradas.length} questões com esses filtros, então a lista vai com todas elas.</p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-stone-500">Ou baixe a seleção filtrada:</span>
              {user && (
                <div className="flex flex-wrap items-center gap-3">
                  {ehEquipe(acesso, profile) && (
                    <label className="flex items-center gap-2 text-xs text-stone-600">
                      <input type="checkbox" checked={comGabarito} onChange={(e) => setComGabarito(e.target.checked)} />
                      Com gabarito
                    </label>
                  )}
                  <button
                    onClick={baixarPdf}
                    disabled={encontradas.length === 0 || gerandoPdf}
                    className="border border-stone-300 rounded-lg px-4 py-2 text-xs font-medium hover:bg-stone-50 disabled:opacity-50"
                  >
                    {gerandoPdf ? 'Gerando PDF...' : comGabarito && ehEquipe(acesso, profile) ? `Baixar PDF com gabarito (${encontradas.length})` : `Baixar PDF (${encontradas.length})`}
                  </button>
                </div>
              )}
              </div>
            </div>
            {erroPdf && (
              <p className="text-sm text-red-600 mt-3">PDF: {erroPdf}</p>
            )}
            {encontradas.length === 0 && (
              <div className="mt-4 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-center">
                <p className="font-serif text-base text-slate-900">Nenhuma questão com esses filtros</p>
                <p className="text-sm text-stone-500 mt-1">Tente ampliar o assunto ou remover um filtro para ver mais opções.</p>
              </div>
            )}
          </div>
        )}

        {tela === 'filtros' && user && !equipe && temRecurso(acesso, 'cronograma', profile) && (
          <Espaco
            userId={user.id}
            onRetomar={retomar}
            onProvas={() => setTela('provas-lista')}
            onQuestoes={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          />
        )}

        {tela === 'quiz' && lista[indice] && (
          <div className="card">
            <div className="flex justify-between items-center mb-3">
              <button onClick={() => setTela(origemLista === 'prova' ? 'provas-lista' : 'filtros')} className="text-xs text-stone-400 underline">
                ← {origemLista === 'prova' ? 'provas' : 'filtros'}
              </button>
              <span className="text-xs text-stone-500">
                Questão {indice + 1} de {lista.length} · {respostas.filter((r) => r.acertou).length} acerto{respostas.filter((r) => r.acertou).length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="w-full bg-stone-200 rounded-full h-1.5 mb-5" aria-label={`Progresso: questão ${indice + 1} de ${lista.length}`}>
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-200"
                style={{ width: `${((indice + (respondida ? 1 : 0)) / lista.length) * 100}%` }}
              />
            </div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {origemLista === 'prova' && provaAtual && (
                <span className="inline-block bg-emerald-700 text-white text-xs uppercase tracking-wider px-3 py-1 rounded-full">
                  {provaAtual.titulo}
                </span>
              )}
              <span className="inline-block bg-emerald-700 text-white text-xs uppercase tracking-wider px-3 py-1 rounded-full">
                {lista[indice].instituto} · {lista[indice].ano} · {lista[indice].disciplina} · {lista[indice].assunto}
              </span>
              {lista[indice].dificuldade && (
                <span className={`inline-block text-xs uppercase tracking-wider px-2 py-1 rounded-full border ${
                  lista[indice].dificuldade === 'Fácil' ? 'bg-emerald-50 border-emerald-300 text-emerald-700' :
                  lista[indice].dificuldade === 'Médio' ? 'bg-amber-50 border-amber-300 text-amber-700' :
                  'bg-red-50 border-red-300 text-red-700'
                }`}>
                  {lista[indice].dificuldade}
                </span>
              )}
              {lista[indice].padrao && (
                <span className="inline-block bg-stone-100 border border-stone-300 text-stone-600 text-xs px-2 py-1 rounded-full">
                  {rotuloPadrao(lista[indice].padrao)}
                </span>
              )}
            </div>
            {(lista[indice].imagens_urls?.length ? lista[indice].imagens_urls : [lista[indice].imagem_url])
              .filter(Boolean)
              .map((url, n) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={url}
                  src={url}
                  alt={`Imagem ${n + 1} da questão`}
                  className="w-full max-w-xs mx-auto my-3 rounded-lg border border-stone-200"
                />
              ))}
            <p className="text-base text-slate-900 mb-5 leading-[1.7]">{lista[indice].enunciado}</p>
            <div className="space-y-2 mb-4">
              {lista[indice].opcoes.map((opcao, i) => {
                const letra = LETRAS[i];
                let borda = letra === selecionada ? 'border-slate-900 bg-stone-50' : 'border-stone-300';
                let bolha = letra === selecionada ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-900 text-slate-900';
                let texto = 'text-slate-900';
                if (respondida) {
                  if (letra === resultadoAtual?.correta) {
                    borda = 'border-emerald-600 bg-emerald-50';
                    bolha = 'bg-emerald-600 border-emerald-600 text-white';
                  } else if (letra === selecionada) {
                    borda = 'border-red-500 bg-red-50';
                    bolha = 'bg-red-500 border-red-500 text-white';
                  } else {
                    borda = 'border-stone-200';
                    bolha = 'border-stone-300 text-stone-400';
                    texto = 'text-stone-400';
                  }
                }
                return (
                  <button
                    key={letra}
                    onClick={() => { if (!respondida) { setSelecionada(letra); setErroResposta(''); } }}
                    disabled={respondida}
                    className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition-colors duration-150 ${borda}`}
                  >
                    <span className={`flex items-center justify-center w-8 h-8 rounded-full border-2 font-bold text-sm flex-shrink-0 ${bolha}`}>
                      {letra}
                    </span>
                    <span className={`text-sm ${texto}`}>{opcao}</span>
                  </button>
                );
              })}
            </div>
            {erroResposta && !respondida && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-3">
                <p className="text-sm font-semibold text-red-700">Não foi possível registrar sua resposta.</p>
                <p className="text-xs text-red-600 mt-1">Detalhe: {erroResposta}</p>
                <p className="text-xs text-stone-600 mt-1">Sua alternativa continua selecionada. Toque em confirmar para tentar novamente.</p>
              </div>
            )}
            {!respondida && (
              <button
                onClick={responder}
                disabled={!selecionada || respondendo}
                className="w-full bg-emerald-700 text-white text-sm font-semibold py-3 rounded-lg disabled:bg-stone-300 disabled:text-stone-500 transition"
              >
                {respondendo ? 'Registrando...' : selecionada ? `Confirmar alternativa ${selecionada}` : 'Escolha uma alternativa'}
              </button>
            )}
            {respondida && (
              <div className="border-t border-stone-200 pt-4">
                <p className={`text-sm font-bold mb-2 ${resultadoAtual?.acertou ? 'text-emerald-700' : 'text-red-600'}`}>
                  {resultadoAtual?.acertou
                    ? '✓ Você acertou!'
                    : `✗ Você errou.${resultadoAtual?.correta ? ` Resposta correta: ${resultadoAtual.correta}` : ''}`}
                </p>
                <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 mb-4 min-h-[3rem]">
                  <p className="text-xs uppercase tracking-wider text-stone-400 mb-1">Explicação</p>
                  {carregandoExplicacao ? (
                    <p className="text-sm text-stone-400 italic">Gerando explicação com IA...</p>
                  ) : (
                    <div className="text-sm text-stone-700 leading-relaxed">{explicacao ? renderizarTextoFormatado(explicacao) : 'Explicação ainda não disponível para esta questão. Confira a alternativa correta e, se continuar em dúvida, leve a questão para a professora.'}</div>
                  )}
                </div>
                <button
                  onClick={proxima}
                  disabled={carregandoExplicacao}
                  className="w-full bg-emerald-700 text-white text-sm font-semibold py-3 rounded-lg disabled:bg-stone-300 transition"
                >
                  {indice + 1 < lista.length ? 'Próxima questão' : 'Ver resultado'}
                </button>
              </div>
            )}
          </div>
        )}

        {tela === 'resultado' && (
          <div className="card">
            <p className="text-xs uppercase tracking-wider text-stone-400 mb-1">Resultado</p>
            <p className="text-3xl font-bold text-slate-900 mb-1">
              {respostas.filter((r) => r.acertou).length} / {respostas.length}
            </p>
            <p className="text-sm text-stone-500 mb-4">
              {Math.round((respostas.filter((r) => r.acertou).length / respostas.length) * 100)}% de acertos
            </p>
            <p className="text-xs uppercase tracking-wider text-stone-400 mb-2">Desempenho por assunto</p>
            <div className="space-y-2 mb-5">
              {Object.entries(resumoPorAssunto()).map(([assunto, dados]) => {
                const pct = Math.round((dados.acertos / dados.total) * 100);
                const cor = pct >= 70 ? 'bg-emerald-600' : pct >= 40 ? 'bg-amber-500' : 'bg-red-500';
                return (
                  <div key={assunto}>
                    <div className="flex justify-between text-xs text-stone-600 mb-1">
                      <span>{assunto}</span>
                      <span className="font-mono">{dados.acertos}/{dados.total}</span>
                    </div>
                    <div className="w-full bg-stone-200 rounded-full h-2">
                      <div className={`h-2 rounded-full ${cor}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => setTela(origemLista === 'prova' ? 'provas-lista' : 'filtros')}
              className="w-full bg-emerald-700 text-white text-sm font-semibold py-3 rounded-lg transition"
            >
              {origemLista === 'prova' ? 'Voltar para provas' : 'Nova lista'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
