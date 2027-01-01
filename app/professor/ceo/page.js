'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';

const CORES = ['#047857', '#0f766e', '#65a30d', '#ca8a04', '#b45309', '#be123c', '#7c3aed', '#2563eb', '#0891b2', '#4d7c0f', '#a16207', '#9f1239'];
const NIVEL_ROTULO = { facil: 'Fácil', medio: 'Médio', avancado: 'Avançado', sem_classificacao: 'Sem classificação' };
const CONFIANCA_ROTULO = { alta: 'alta', media: 'média', baixa: 'baixa (revisão humana)', sem_confianca: 'sem confiança registrada' };

// Linha de desempenho real: acerto observado ou "ainda sem dados".
// Tempo por questão e resposta em branco não são registrados hoje.
function textoDesempenho(d) {
  if (!d || !d.respostas) return 'ainda sem dados de resposta';
  const base = `${d.pctAcerto}% de acerto em ${d.respostas} resposta${d.respostas > 1 ? 's' : ''}`;
  return d.observada ? `${base} · ${d.observada}` : `${base} · poucos dados para ler a dificuldade`;
}


// Texto do banco vem com markdown (**negrito**, *itálico*): renderiza
// formatado, sem asterisco literal na tela. Sem HTML cru: só nós React.
function inlineFormatado(texto, chaveBase) {
  return String(texto || '')
    .split(/(\*\*(?!\s)[\s\S]+?(?<!\s)\*\*|__(?!\s)[\s\S]+?(?<!\s)__|\*(?!\s)[^*\n]+?(?<!\s)\*|`[^`]+`)/g)
    .map((parte, i) => {
      const chave = `${chaveBase}-${i}`;
      if (/^(\*\*|__)/.test(parte) && parte.length > 4) {
        return <strong key={chave}>{inlineFormatado(parte.slice(2, -2), chave)}</strong>;
      }
      if (parte.startsWith('*') && parte.endsWith('*') && parte.length > 2) {
        return <em key={chave}>{inlineFormatado(parte.slice(1, -1), chave)}</em>;
      }
      if (parte.startsWith('`') && parte.endsWith('`') && parte.length > 2) {
        return <code key={chave}>{parte.slice(1, -1)}</code>;
      }
      // Marcador solto sem par não aparece; "*" de multiplicação fica.
      return parte.replace(/\*\*/g, '');
    });
}

function TextoFormatado({ texto, className = '' }) {
  const paragrafos = String(texto || '').split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
  return (
    <div className={className}>
      {paragrafos.map((paragrafo, pi) => (
        <p key={pi} className={pi > 0 ? 'mt-2' : undefined}>
          {paragrafo.split('\n').map((linha, li) => (
            <span key={li}>
              {li > 0 && <br />}
              {inlineFormatado(linha.replace(/^#{1,6}\s+/, ''), `${pi}-${li}`)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

function semMarkdown(texto) {
  return String(texto || '').replace(/\*\*|__|[*`]/g, '').replace(/\s+/g, ' ').trim();
}

function fatias(filhos) {
  const total = filhos.reduce((s, f) => s + f.total, 0) || 1;
  let angulo = -Math.PI / 2;
  // Mais de 12 itens: os menores viram a fatia "Outros", para a pizza fechar.
  const visiveis = filhos.length > 12
    ? [...filhos.slice(0, 11), { nome: 'Outros', agrupado: true, total: filhos.slice(11).reduce((s, f) => s + f.total, 0) }]
    : filhos;
  return visiveis.map((f, i) => {
    const fracao = f.total / total;
    const inicio = angulo;
    angulo += fracao * Math.PI * 2;
    const r = 90, cx = 100, cy = 100;
    const p = (a) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    const d = fracao >= 0.999
      ? `M ${cx - r},${cy} a ${r},${r} 0 1,0 ${r * 2},0 a ${r},${r} 0 1,0 ${-r * 2},0`
      : `M ${cx},${cy} L ${p(inicio)} A ${r},${r} 0 ${fracao > 0.5 ? 1 : 0} 1 ${p(angulo)} Z`;
    return { ...f, d, cor: CORES[i % CORES.length], pct: Math.round(fracao * 1000) / 10 };
  });
}

export default function CentralCeo() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [caminho, setCaminho] = useState([]);
  // Padrão por disciplina somando todos os IFs: Todos > Matemática >
  // assunto > 3.3/4.3 > famílias completas, sem escolher instituto antes.
  const [visao, setVisao] = useState('disciplina');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState('');
  const [chaveBusca, setChaveBusca] = useState('');
  const [resultadoBusca, setResultadoBusca] = useState(null);
  const [erroBusca, setErroBusca] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [apoioAberto, setApoioAberto] = useState(false);

  const buscarChave = async () => {
    const chave = chaveBusca.trim();
    if (!chave || buscando) return;
    setBuscando(true); setErroBusca(''); setResultadoBusca(null); setApoioAberto(false);
    try {
      const r = await apiFetch(`/api/central-ceo/busca-chave?chave=${encodeURIComponent(chave)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Não consegui buscar essa chave.');
      setResultadoBusca(d.questao);
    } catch (e) { setErroBusca(e.message); }
    finally { setBuscando(false); }
  };

  const ir = (novoCaminho) => {
    setCaminho(novoCaminho);
    setBusca('');
  };

  useEffect(() => {
    apiFetch('/api/central-ceo')
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'Sem acesso à Central CEO.');
        setDados(d);
      })
      .catch((e) => setErro(e.message));
  }, []);

  const no = useMemo(() => {
    let atual = visao === 'disciplina' ? (dados?.arvorePorDisciplina || dados?.arvore) : dados?.arvore;
    for (const nome of caminho) atual = atual?.filhos.find((f) => f.nome === nome) || atual;
    return atual;
  }, [dados, caminho, visao]);

  const trocarVisao = (nova) => { setVisao(nova); ir([]); };

  if (erro) return <main className="p-6 text-sm text-rose-700">{erro}</main>;
  if (!dados || !no) return <main className="p-6 text-sm text-stone-500">Carregando o banco de questões…</main>;

  // A pizza usa sempre o nível inteiro; a busca filtra só a lista.
  const pizza = fatias(no.filhos);
  const cores = new Map(pizza.map((f) => [f.nome, f.cor]));
  const total = no.filhos.reduce((s, f) => s + f.total, 0) || 1;
  const lista = no.filhos.filter((f) => f.nome.toLowerCase().includes(busca.toLowerCase()));
  const pendencia = dados.pendencias.find((p) => p.chave === aberta);
  const niveis = ['facil', 'medio', 'avancado', 'sem_classificacao'];

  return (
    <main className="mx-auto w-full max-w-6xl overflow-x-hidden p-3 sm:p-6">
      <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-slate-900">Central CEO</h1>
      <p className="mt-1 text-xs text-stone-500">
        Banco real, atualizado a cada abertura · {dados.totais.questoes.toLocaleString('pt-BR')} questões ·{' '}
        {dados.totais.comChave.toLocaleString('pt-BR')} com chave · {dados.totais.anuladas} anuladas ·{' '}
        {dados.totais.simulados ?? '—'} simulados
        {dados.totais.respostas != null && ` · ${dados.totais.respostas.toLocaleString('pt-BR')} respostas registradas`}
        {!dados.confiancaNoBanco && ' · confiança BNCC ainda não aplicada no banco (aguardando amostra do patch)'}
        {!dados.ceoEmailConfigurado && ' · trava por login CEO ainda não configurada no servidor (só equipe)'}
      </p>

      <section className="mt-4 rounded-2xl border border-stone-200 bg-white p-4" aria-label="Buscar questão por chave">
        <h2 className="text-sm font-semibold text-slate-900">Buscar questão por chave</h2>
        <p className="mt-1 text-xs text-stone-500">Cole a chave do roteiro/book (ex.: IFRN-2024-Q22, IFPE-2025.1-Q15) para conferir enunciado, alternativas e gabarito antes de gravar.</p>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input value={chaveBusca} onChange={(e) => setChaveBusca(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') buscarChave(); }}
            placeholder="IFRN-2024-Q22" aria-label="Chave da questão"
            className="min-w-0 flex-1 rounded-lg border border-stone-200 px-3 py-2 text-sm uppercase" />
          <button onClick={buscarChave} disabled={buscando || !chaveBusca.trim()}
            className="shrink-0 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {buscando ? 'Buscando…' : 'Buscar'}
          </button>
        </div>
        {erroBusca && <p className="mt-2 text-sm text-rose-700">{erroBusca}</p>}
        {resultadoBusca && (
          <div className="mt-3 border-t border-stone-100 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-base font-bold text-slate-900">{resultadoBusca.chave}</span>
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-bold text-white">gabarito: {resultadoBusca.gabarito || '—'}</span>
              {resultadoBusca.anulada && <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">anulada</span>}
              {[resultadoBusca.instituto, resultadoBusca.provaCodigo || resultadoBusca.ano, resultadoBusca.disciplina,
                resultadoBusca.assunto, resultadoBusca.dificuldade].filter(Boolean).map((m) => (
                <span key={m} className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-600">{m}</span>
              ))}
            </div>

            <div className="mt-3 rounded-xl border-l-4 border-emerald-700 bg-emerald-50/60 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">Comando</p>
              <TextoFormatado texto={resultadoBusca.enunciado} className="mt-1 text-[15px] leading-relaxed text-slate-900" />
            </div>

            {resultadoBusca.imagens?.map((u) => (
              <img key={u} src={u} alt="Imagem da questão" className="mt-3 h-auto max-h-96 w-auto max-w-full rounded-lg border border-stone-200" />
            ))}
            {resultadoBusca.descricaoVisual && (
              <details className="mt-2 text-xs text-stone-500"><summary className="cursor-pointer py-1">Ver descrição da imagem</summary>
                <TextoFormatado texto={resultadoBusca.descricaoVisual} className="mt-1" /></details>
            )}

            <ol className="mt-3 space-y-1.5">
              {resultadoBusca.opcoes.map((opcao, i) => {
                const letra = 'ABCDE'[i] || String(i + 1);
                const certa = letra === resultadoBusca.gabarito;
                return (
                  <li key={i} className={`flex gap-2.5 rounded-xl border px-3 py-2.5 text-sm leading-relaxed ${certa ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-950' : 'border-stone-100 bg-stone-50 text-stone-700'}`}>
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${certa ? 'bg-emerald-700 text-white' : 'bg-white text-stone-500'}`}>{letra}</span>
                    <span className="min-w-0">
                      <TextoFormatado texto={opcao} />
                      {certa && <span className="mt-0.5 block text-xs font-bold text-emerald-700">✓ gabarito</span>}
                    </span>
                  </li>
                );
              })}
            </ol>

            {resultadoBusca.textoApoio && (
              <div className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">Texto de apoio</p>
                {apoioAberto || resultadoBusca.textoApoio.length <= 600 ? (
                  <TextoFormatado texto={resultadoBusca.textoApoio} className="mt-1.5 text-sm leading-relaxed text-stone-700" />
                ) : (
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                    {semMarkdown(resultadoBusca.textoApoio).slice(0, 280)}…
                  </p>
                )}
                {resultadoBusca.textoApoio.length > 600 && (
                  <button onClick={() => setApoioAberto(!apoioAberto)} aria-expanded={apoioAberto}
                    className="mt-2 min-h-10 rounded-lg bg-stone-100 px-3 py-2 text-sm font-semibold text-slate-800">
                    {apoioAberto ? 'Recolher texto de apoio' : `Ler texto completo (${resultadoBusca.textoApoio.length.toLocaleString('pt-BR')} caracteres)`}
                  </button>
                )}
              </div>
            )}

            <div className="mt-3 space-y-1 text-xs leading-relaxed text-stone-500">
              {resultadoBusca.subassunto && resultadoBusca.subassunto !== resultadoBusca.assunto && (
                <p>Subassunto: {resultadoBusca.subassunto}</p>
              )}
              {resultadoBusca.familia && <p>Família de raciocínio: {resultadoBusca.familia}</p>}
              {resultadoBusca.bnccCodigos && (
                <p>BNCC: {Array.isArray(resultadoBusca.bnccCodigos) ? resultadoBusca.bnccCodigos.join(', ') : resultadoBusca.bnccCodigos}
                  {resultadoBusca.bnccConfianca ? ` · confiança ${CONFIANCA_ROTULO[resultadoBusca.bnccConfianca] || resultadoBusca.bnccConfianca}` : ''}
                  {resultadoBusca.bnccOQueProvaCobra ? ` · ${resultadoBusca.bnccOQueProvaCobra}` : ''}</p>
              )}
              <p>Desempenho real: {textoDesempenho(resultadoBusca.desempenho)} · tempo e branco: ainda sem dados</p>
              {resultadoBusca.simulados?.length > 0 && (
                <p>Simulados: {resultadoBusca.simulados.map((sim) => `${sim.codigo || sim.titulo || 'simulado'} (${sim.status || 'sem status'})`).join(' · ')}</p>
              )}
              {resultadoBusca.fonteOficial && <p className="text-stone-400">Fonte: {resultadoBusca.fonteOficial}</p>}
            </div>
          </div>
        )}
      </section>

      <section className="mt-4" aria-label="Pendências do banco">
        <h2 className="text-sm font-semibold text-slate-900">Pendências do banco</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {dados.pendencias.map((p) => (
            <button key={p.chave} disabled={!p.total} aria-expanded={aberta === p.chave}
              onClick={() => setAberta(aberta === p.chave ? '' : p.chave)}
              className={`rounded-xl border p-3 text-left disabled:opacity-50 ${aberta === p.chave ? 'border-emerald-700 bg-emerald-50' : 'border-stone-200 bg-white'}`}>
              <strong className="block text-lg sm:text-xl text-slate-900">{p.total.toLocaleString('pt-BR')}</strong>
              <span className="block break-words text-xs leading-snug text-stone-500">{p.rotulo}</span>
            </button>
          ))}
        </div>
        {pendencia && (
          <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white p-3">
            {pendencia.total > pendencia.itens.length && (
              <p className="text-xs text-stone-500">Mostrando {pendencia.itens.length} de {pendencia.total.toLocaleString('pt-BR')}.</p>
            )}
            {pendencia.itens.map((q, i) => (
              <p key={i} className="mt-2 text-xs text-stone-600"><strong>{q.nome}</strong> — {semMarkdown(q.enunciado)}</p>
            ))}
          </div>
        )}
      </section>

      <div className="mt-4 flex flex-wrap gap-1 text-xs" role="group" aria-label="Visão da Central CEO">
        <button onClick={() => trocarVisao('disciplina')} aria-pressed={visao === 'disciplina'}
          className={`min-h-9 rounded-full px-3 py-1.5 font-semibold ${visao === 'disciplina' ? 'bg-slate-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
          Por disciplina (todos os IFs)
        </button>
        <button onClick={() => trocarVisao('instituto')} aria-pressed={visao === 'instituto'}
          className={`min-h-9 rounded-full px-3 py-1.5 font-semibold ${visao === 'instituto' ? 'bg-slate-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
          Por instituto
        </button>
      </div>

      <nav className="mt-2 flex flex-wrap gap-1 text-xs" aria-label="Caminho">
        <button onClick={() => ir([])} className="rounded-full bg-emerald-700 px-3 py-1.5 font-semibold text-white">Todos os IFs</button>
        {caminho.map((nome, i) => (
          <button key={i} onClick={() => ir(caminho.slice(0, i + 1))}
            className="max-w-full break-words rounded-full bg-emerald-50 px-3 py-1.5 text-left font-semibold text-emerald-800">{nome}</button>
        ))}
      </nav>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3 sm:p-4">
          <h2 className="text-sm font-semibold text-slate-900">{no.nome} · {no.total.toLocaleString('pt-BR')} questões</h2>
          {pizza.length ? (
            <div className="mt-2 flex min-w-0 flex-col items-center gap-4">
              <svg viewBox="0 0 200 200" className="h-auto w-full max-w-64 shrink-0" role="img" aria-label="Gráfico em pizza">
                {pizza.map((f) => (
                  <path key={f.nome} d={f.d} fill={f.cor} stroke="#fff" strokeWidth="1.5"
                    className="cursor-pointer hover:opacity-80" onClick={() => !f.agrupado && ir([...caminho, f.nome])}>
                    <title>{f.nome}: {f.total} ({f.pct}%)</title>
                  </path>
                ))}
              </svg>
              <ul className="max-h-80 w-full min-w-0 flex-1 space-y-1 overflow-y-auto text-sm lg:text-xs">
                {lista.map((f) => (
                  <li key={f.nome}>
                    <button onClick={() => ir([...caminho, f.nome])}
                      className="flex min-h-9 w-full items-center gap-2 rounded px-1 py-1 text-left hover:bg-stone-50">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: cores.get(f.nome) || cores.get('Outros') }} />
                      <span className="min-w-0 flex-1 break-words">{f.nome}</span><strong className="shrink-0">{f.total}</strong>
                      <span className="shrink-0 text-stone-400">{Math.round((f.total / total) * 1000) / 10}%</span>
                    </button>
                  </li>
                ))}
                {!lista.length && <li className="text-stone-500">Nada encontrado neste nível.</li>}
              </ul>
            </div>
          ) : <p className="mt-2 text-xs text-stone-500">Nível mais específico: veja habilidade, raciocínio e questões modelo ao lado.</p>}
          {pizza.length > 0 && (
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar neste nível…"
              className="mt-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-xs" />
          )}
        </section>

        <section className="min-w-0 space-y-4">
          <div className="min-w-0 break-words rounded-2xl border border-stone-200 bg-white p-3 sm:p-4">
            <h3 className="text-sm font-semibold text-slate-900">Habilidade BNCC mais recorrente</h3>
            {no.bncc.length ? no.bncc.map((b) => (
              <p key={b.valor} className="mt-1 break-all text-xs"><strong>{b.valor}</strong> · {b.total} questões</p>
            )) : <p className="mt-1 text-xs text-stone-500">Ainda sem BNCC classificada neste recorte.</p>}
            {no.bnccExcluidasBaixa > 0 && (
              <p className="mt-1 text-xs text-amber-700">{no.bnccExcluidasBaixa} questão(ões) em confiança baixa fora deste ranking — fila de revisão humana, não sustentam relatório por habilidade.</p>
            )}
            <h3 className="mt-4 text-sm font-semibold text-slate-900">Confiança da classificação BNCC</h3>
            <p className="mt-1 text-xs text-stone-600">
              {['alta', 'media', 'baixa', 'sem_confianca'].map((c) => `${CONFIANCA_ROTULO[c]}: ${(no.confianca?.[c] ?? 0).toLocaleString('pt-BR')}`).join(' · ')}
            </p>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">Desempenho real neste recorte</h3>
            <p className="mt-1 text-xs text-stone-600">
              {no.desempenho?.respostas
                ? `${textoDesempenho(no.desempenho)} · ${no.desempenho.questoesComDados} questão(ões) com resposta`
                : 'Ainda sem dados de resposta neste recorte.'}
              {' '}Tempo por questão e branco: ainda sem dados (não registrados hoje).
            </p>
            <h3 className="mt-4 text-sm font-semibold text-slate-900">Famílias de raciocínio neste recorte</h3>
            {no.familias?.length ? no.familias.map((f) => (
              <p key={f.valor} className="mt-1 text-xs"><strong>{f.valor}</strong> · {f.total} questões</p>
            )) : <p className="mt-1 text-xs text-stone-500">Nenhuma família neste recorte ainda. Hoje há famílias em Porcentagem (3.3) e Área e perímetro (4.3): Todos os IFs → Matemática → assunto → subassunto.</p>}
            {no.familiasFila > 0 && (
              <p className="mt-1 text-xs text-stone-500"><strong>Sem família (fila)</strong> · {no.familiasFila} questões</p>
            )}
            <h3 className="mt-4 text-sm font-semibold text-slate-900">Raciocínio que se repete</h3>
            {no.raciocinioRepetido.length ? no.raciocinioRepetido.map((r) => (
              <p key={r.valor} className="mt-1 text-xs">{r.valor} <span className="text-stone-400">({r.total})</span></p>
            )) : <p className="mt-1 text-xs text-stone-500">Ainda sem descrição neste recorte.</p>}
          </div>

          <div className="min-w-0 break-words rounded-2xl border border-stone-200 bg-white p-3 sm:p-4">
            <h3 className="text-sm font-semibold text-slate-900">Questões modelo por nível</h3>
            {niveis.map((nivel) => (
              <div key={nivel} className="mt-3">
                <p className="text-xs font-semibold text-emerald-800">{NIVEL_ROTULO[nivel]} · {no.niveis[nivel]}</p>
                {(no.modelos[nivel] || []).map((m) => (
                  <p key={m.chave} className="mt-1 text-xs text-stone-600"><strong>{m.chave}</strong> — {semMarkdown(m.enunciado)}…
                    <span className="block text-stone-400">{textoDesempenho(m.desempenho)}{m.confianca && m.confianca !== 'sem_confianca' ? ` · BNCC confiança ${CONFIANCA_ROTULO[m.confianca]}` : ''}</span>
                  </p>
                ))}
                {!no.modelos[nivel]?.length && <p className="mt-1 text-xs text-stone-400">Nenhuma classificada neste nível ainda.</p>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
