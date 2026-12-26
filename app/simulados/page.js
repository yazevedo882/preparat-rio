'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Header from '../../components/Header';
import { useAuth } from '../AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { ehEquipe, temRecursoAluno } from '../../lib/acesso';
import TextoFormatado from '../../components/TextoFormatado';
import RedacaoEntrega from '../../components/RedacaoEntrega';
import { apiFetch } from '../../lib/apiFetch';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

export default function Simulados() {
  const { user, profile, acesso, loading } = useAuth();
  const [simulados, setSimulados] = useState([]);
  const [simulado, setSimulado] = useState(null);
  const [questoes, setQuestoes] = useState([]);
  const [tentativaId, setTentativaId] = useState(null);
  const [indice, setIndice] = useState(0);
  const [respostas, setRespostas] = useState({});
  const [resultado, setResultado] = useState(null);
  const [descricaoAberta, setDescricaoAberta] = useState(false);
  const [imagemAmpliada, setImagemAmpliada] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [redacaoEntregue, setRedacaoEntregue] = useState(false);
  const [mostrarRedacao, setMostrarRedacao] = useState(false);
  const [temaRedacao, setTemaRedacao] = useState(null);
  const [restante, setRestante] = useState(null);

  const equipe = ehEquipe(acesso, profile);
  const podeSimulado = temRecursoAluno(acesso, 'simulado', profile);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      window.location.href = '/login';
      return;
    }
    if (equipe) { window.location.href = '/professor'; return; }
    if (!podeSimulado) {
      setCarregando(false);
      return;
    }
    supabase.rpc('meus_simulados_liberados').then(({ data, error }) => {
      if (error) {
        setErro(/meus_simulados_liberados|function|schema cache/i.test(error.message || '')
          ? 'Simulados ainda não foram ativados no banco. A migration 06 precisa ser aplicada e testada antes da liberação.'
          : error.message);
      } else {
        setSimulados(Array.isArray(data) ? data : []);
      }
      setCarregando(false);
    });
  }, [loading, user, podeSimulado, equipe]);

  useEffect(() => {
    if (restante === null || restante <= 0 || resultado) return;
    const t = setTimeout(() => setRestante(restante - 1), 1000);
    return () => clearTimeout(t);
  }, [restante, resultado]);

  async function iniciar(item) {
    if ((item.instituto || '').toUpperCase() === 'IFRN'
      && !window.confirm('Ao iniciar, o cronômetro começa e o tema da redação é revelado dentro do simulado, como na prova. Iniciar agora?')) return;
    setErro('');
    setEnviando(true);
    try {
      const tipo = item.tipo === 'reteste' ? 'reteste' : 'simulado';
      if (tipo === 'reteste' && !item.tentativa_origem_id) {
        throw new Error('Faça e entregue o simulado original antes do reteste.');
      }
      const { data: tentativa, error: erroTentativa } = await supabase.rpc('iniciar_tentativa', {
        p_simulado_id: item.simulado_id,
        p_tipo: tipo,
        p_tentativa_origem_id: item.tentativa_origem_id || null,
      });
      if (erroTentativa) throw erroTentativa;
      const { data: itens, error: erroItens } = await supabase.rpc('questoes_do_simulado', {
        p_simulado_id: item.simulado_id,
      });
      if (erroItens) throw erroItens;
      setSimulado(item);
      setTentativaId(tentativa.tentativa_id);
      setQuestoes(Array.isArray(itens) ? itens : []);
      setRespostas({});
      setResultado(null);
      setIndice(0);
      setRedacaoEntregue(false);
      setMostrarRedacao(false);
      setTemaRedacao(null);
      if ((item.instituto || '').toUpperCase() === 'IFRN') {
        // Tema surpresa: servidor só entrega com a tentativa aberta.
        apiFetch('/api/tema-redacao', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tentativa_id: tentativa.tentativa_id }),
        }).then((r) => r.json()).then((d) => { if (d.tema) setTemaRedacao(d.tema); })
          .catch(() => {});
      }
      setRestante((item.tempo_minutos || 240) * 60);
    } catch (e) {
      setErro(e.message || 'Não foi possível iniciar o simulado.');
    }
    setEnviando(false);
  }

  async function responder(letra) {
    const questao = questoes[indice];
    if (!questao || enviando) return;
    setEnviando(true);
    setErro('');
    const { error } = await supabase.rpc('responder_tentativa', {
      p_tentativa_id: tentativaId,
      p_questao_id: questao.questao_id,
      p_resposta: letra,
    });
    if (error) {
      setErro(`Não foi possível registrar: ${error.message}`);
    } else {
      setRespostas((atual) => ({ ...atual, [questao.questao_id]: letra }));
    }
    setEnviando(false);
  }

  async function entregar() {
    if ((simulado?.instituto || '').toUpperCase() === 'IFRN' && !redacaoEntregue) {
      setMostrarRedacao(true);
      setErro('Simulado IFRN inclui a redação do ano. Entregue a redação (digitada ou foto) antes de entregar o simulado.');
      return;
    }
    setEnviando(true);
    setErro('');
    const { data, error } = await supabase.rpc('entregar_tentativa', {
      p_tentativa_id: tentativaId,
    });
    if (error) setErro(error.message);
    else { setResultado(data); supabase.rpc('gerar_relatorio_yane',{p_tentativa_id:tentativaId}).then(({error})=>{ if(error) setErro(`Simulado entregue. Relatório Yane ainda não gerado: ${error.message}`); }); }
    setEnviando(false);
  }

  if (loading || carregando) {
    return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando simulados...</p></main>;
  }

  const questao = questoes[indice];
  const imagens = questao
    ? (questao.imagens_urls?.length ? questao.imagens_urls : [questao.imagem_url]).filter(Boolean)
    : [];

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Simulados</h1>
        <p className="text-sm text-stone-600 mb-5">
          {profile?.instituto_alvo
            ? `Instituto-alvo: ${profile.instituto_alvo}. Só aparecem simulados liberados desse instituto.`
            : 'Seu instituto-alvo ainda não foi preenchido. Peça à professora para cadastrar antes da liberação.'}
        </p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}

        {!podeSimulado && (
          <section className="card text-sm space-y-2">
            <p>Seu plano atual não inclui simulados.</p>
            {acesso?.plano_codigo && (
              <Link href="/upgrade" className="underline text-emerald-700">
                Pedir upgrade pagando a diferença
              </Link>
            )}
          </section>
        )}

        {podeSimulado && !simulado && (
          <section className="card space-y-3">
            {simulados.length === 0 && <p className="text-sm text-stone-600">Nenhum simulado liberado para você ainda.</p>}
            {simulados.map((item) => (
              <button
                key={item.simulado_id}
                onClick={() => iniciar(item)}
                disabled={enviando || item.status !== 'publicado'}
                className="w-full text-left border border-stone-200 rounded-xl p-4 hover:bg-stone-50 disabled:opacity-50"
              >
                <span className="block font-semibold text-slate-900">
                  {item.semana ? `Semana ${item.semana} · ` : ''}{item.titulo}
                </span>
                <span className="block text-xs text-stone-500 mt-1">
                  {item.instituto} · {item.prova_codigo} · {item.tipo} · {item.total_pontuaveis} pontuáveis
                  {item.total_anuladas ? ` · ${item.total_anuladas} anulada(s) sem pontuar` : ''}
                </span>
              </button>
            ))}
          </section>
        )}

        {simulado && questao && !resultado && (
          <section className="card">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-stone-500 mb-3">
              <span>{simulado.titulo}</span>
              <span>Questão {indice + 1} de {questoes.length}</span>
              {restante !== null && <span>Tempo restante: {Math.floor(Math.max(restante,0)/3600)}h{String(Math.floor((Math.max(restante,0)%3600)/60)).padStart(2,'0')}m{String(Math.max(restante,0)%60).padStart(2,'0')}s</span>}
            </div>
            {questao.anulada && (
              <p className="inline-block bg-amber-50 border border-amber-300 text-amber-800 text-xs font-semibold px-3 py-1 rounded-full mb-3">
                Questão anulada — não pontua
              </p>
            )}
            <p className="text-xs uppercase tracking-wider text-stone-500 mb-3">
              {questao.disciplina}
            </p>
            {questao.texto_apoio && (
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 text-sm whitespace-pre-wrap mb-4">
                <TextoFormatado texto={questao.texto_apoio} />
              </div>
            )}
            {imagens.map((url, i) => (
              <button key={url} onClick={() => setImagemAmpliada(url)} className="block mx-auto my-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Imagem ${i + 1} da questão. Toque para ampliar.`} className="max-w-full rounded-lg border border-stone-200" />
                <span className="block text-xs text-stone-500 mt-1">Toque para ampliar</span>
              </button>
            ))}
            {questao.imagem_pendente && imagens.length === 0 && (
              <p className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3 mb-4">
                Recorte visual ainda pendente de publicação. Avise a professora antes de considerar esta questão fiel à prova.
              </p>
            )}
            {questao.descricao_visual && (
              <div className="mb-4">
                <button onClick={() => setDescricaoAberta((v) => !v)} className="text-xs underline text-stone-500">
                  {descricaoAberta ? 'Ocultar descrição' : 'Ver descrição'}
                </button>
                {descricaoAberta && <p className="text-sm text-stone-600 mt-2 whitespace-pre-wrap">{questao.descricao_visual}</p>}
              </div>
            )}
            <p className="text-sm text-slate-900 whitespace-pre-wrap mb-4"><TextoFormatado texto={questao.enunciado} /></p>
            <div className="space-y-2 mb-5">
              {(questao.opcoes || []).map((opcao, i) => {
                const letra = LETRAS[i];
                const marcada = respostas[questao.questao_id] === letra;
                return (
                  <button
                    key={letra}
                    onClick={() => responder(letra)}
                    disabled={enviando}
                    className={`w-full flex gap-3 items-center text-left p-3 rounded-lg border-2 ${marcada ? 'border-emerald-700 bg-emerald-50' : 'border-stone-300'}`}
                  >
                    <strong>{letra}</strong><span className="text-sm"><TextoFormatado texto={opcao} /></span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <button disabled={indice === 0} onClick={() => { setIndice(indice - 1); setDescricaoAberta(false); }} className="border rounded-lg px-4 py-2 text-sm disabled:opacity-40">Anterior</button>
              {indice + 1 < questoes.length ? (
                <button onClick={() => { setIndice(indice + 1); setDescricaoAberta(false); }} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold">Próxima</button>
              ) : (
                <button onClick={entregar} disabled={enviando} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
                  {enviando ? 'Entregando...' : 'Entregar simulado'}
                </button>
              )}
            </div>
          </section>
        )}

        {simulado && !resultado && (simulado.instituto || '').toUpperCase() === 'IFRN' && temaRedacao && (
          <section className="card mt-4 space-y-3">
            <button onClick={() => setMostrarRedacao((v) => !v)} className="border rounded-lg px-4 py-2 text-sm">
              {mostrarRedacao ? 'Ocultar redação' : redacaoEntregue ? 'Redação entregue ✓' : 'Redação do simulado — tema revelado, cronômetro rodando'}
            </button>
            {mostrarRedacao && !redacaoEntregue && (
              <RedacaoEntrega
                tema={temaRedacao}
                tentativaId={tentativaId}
                simuladoId={simulado.simulado_id}
                onEntregue={() => setRedacaoEntregue(true)}
              />
            )}
          </section>
        )}

        {resultado && (
          <section className="card">
            <p className="text-xs uppercase tracking-wider text-stone-400">Resultado</p>
            <p className="text-3xl font-bold">{resultado.acertos} / {resultado.total}</p>
            <p className="text-sm text-stone-600 mb-4">
              {(simulado?.instituto || '').toUpperCase() === 'IFRN' ? 'Redação: entregue, aguardando correção (sem nota automática). ' : ''}{resultado.respondidas} pontuáveis respondidas · {resultado.erros} erro(s)
              {resultado.total_anuladas ? ` · ${resultado.total_anuladas} anulada(s) fora da nota` : ''}
            </p>
            <div className="space-y-2">
              {(resultado.detalhes || []).map((item) => (
                <p key={item.numero} className="text-sm border-b border-stone-100 pb-2">
                  {item.numero}. {item.anulada
                    ? 'Questão anulada — não pontua'
                    : `${item.acertou ? 'Acertou' : 'Errou'} · sua resposta ${item.resposta || '—'} · gabarito ${item.correta || '—'}`}
                </p>
              ))}
            </div>
          </section>
        )}

        {imagemAmpliada && (
          <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4" onClick={() => setImagemAmpliada(null)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imagemAmpliada} alt="Imagem da questão ampliada" className="max-w-full max-h-full bg-white rounded-lg" />
          </div>
        )}
      </div>
    </main>
  );
}
