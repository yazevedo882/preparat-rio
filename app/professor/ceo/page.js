'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';

const CORES = ['#047857', '#0f766e', '#65a30d', '#ca8a04', '#b45309', '#be123c', '#7c3aed', '#2563eb', '#0891b2', '#4d7c0f', '#a16207', '#9f1239'];
const NIVEL_ROTULO = { facil: 'Fácil', medio: 'Médio', avancado: 'Avançado', sem_classificacao: 'Sem classificação' };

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
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState('');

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
    let atual = dados?.arvore;
    for (const nome of caminho) atual = atual?.filhos.find((f) => f.nome === nome) || atual;
    return atual;
  }, [dados, caminho]);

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
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      <h1 className="font-serif text-3xl font-semibold text-slate-900">Central CEO</h1>
      <p className="mt-1 text-xs text-stone-500">
        Banco real, atualizado a cada abertura · {dados.totais.questoes.toLocaleString('pt-BR')} questões ·{' '}
        {dados.totais.comChave.toLocaleString('pt-BR')} com chave · {dados.totais.anuladas} anuladas ·{' '}
        {dados.totais.simulados ?? '—'} simulados
        {!dados.ceoEmailConfigurado && ' · trava por login CEO ainda não configurada no servidor (só equipe)'}
      </p>

      <section className="mt-4" aria-label="Pendências do banco">
        <h2 className="text-sm font-semibold text-slate-900">Pendências do banco</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {dados.pendencias.map((p) => (
            <button key={p.chave} disabled={!p.total} aria-expanded={aberta === p.chave}
              onClick={() => setAberta(aberta === p.chave ? '' : p.chave)}
              className={`rounded-xl border p-3 text-left disabled:opacity-50 ${aberta === p.chave ? 'border-emerald-700 bg-emerald-50' : 'border-stone-200 bg-white'}`}>
              <strong className="block text-xl text-slate-900">{p.total.toLocaleString('pt-BR')}</strong>
              <span className="text-xs text-stone-500">{p.rotulo}</span>
            </button>
          ))}
        </div>
        {pendencia && (
          <div className="mt-2 max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white p-3">
            {pendencia.total > pendencia.itens.length && (
              <p className="text-xs text-stone-500">Mostrando {pendencia.itens.length} de {pendencia.total.toLocaleString('pt-BR')}.</p>
            )}
            {pendencia.itens.map((q, i) => (
              <p key={i} className="mt-2 text-xs text-stone-600"><strong>{q.nome}</strong> — {q.enunciado}</p>
            ))}
          </div>
        )}
      </section>

      <nav className="mt-4 flex flex-wrap gap-1 text-xs" aria-label="Caminho">
        <button onClick={() => ir([])} className="rounded-full bg-emerald-700 px-3 py-1.5 font-semibold text-white">Todos os IFs</button>
        {caminho.map((nome, i) => (
          <button key={i} onClick={() => ir(caminho.slice(0, i + 1))}
            className="rounded-full bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800">{nome}</button>
        ))}
      </nav>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">{no.nome} · {no.total.toLocaleString('pt-BR')} questões</h2>
          {pizza.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-4">
              <svg viewBox="0 0 200 200" className="h-52 w-52 shrink-0" role="img" aria-label="Gráfico em pizza">
                {pizza.map((f) => (
                  <path key={f.nome} d={f.d} fill={f.cor} stroke="#fff" strokeWidth="1.5"
                    className="cursor-pointer hover:opacity-80" onClick={() => !f.agrupado && ir([...caminho, f.nome])}>
                    <title>{f.nome}: {f.total} ({f.pct}%)</title>
                  </path>
                ))}
              </svg>
              <ul className="max-h-72 min-w-44 flex-1 space-y-1 overflow-y-auto text-xs">
                {lista.map((f) => (
                  <li key={f.nome}>
                    <button onClick={() => ir([...caminho, f.nome])}
                      className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-stone-50">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: cores.get(f.nome) || cores.get('Outros') }} />
                      <span className="flex-1">{f.nome}</span><strong>{f.total}</strong>
                      <span className="text-stone-400">{Math.round((f.total / total) * 1000) / 10}%</span>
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

        <section className="space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900">Habilidade BNCC mais recorrente</h3>
            {no.bncc.length ? no.bncc.map((b) => (
              <p key={b.valor} className="mt-1 text-xs"><strong>{b.valor}</strong> · {b.total} questões</p>
            )) : <p className="mt-1 text-xs text-stone-500">Ainda sem BNCC classificada neste recorte.</p>}
            <h3 className="mt-4 text-sm font-semibold text-slate-900">Raciocínio que se repete</h3>
            {no.raciocinioRepetido.length ? no.raciocinioRepetido.map((r) => (
              <p key={r.valor} className="mt-1 text-xs">{r.valor} <span className="text-stone-400">({r.total})</span></p>
            )) : <p className="mt-1 text-xs text-stone-500">Ainda sem descrição neste recorte.</p>}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <h3 className="text-sm font-semibold text-slate-900">Questões modelo por nível</h3>
            {niveis.map((nivel) => (
              <div key={nivel} className="mt-3">
                <p className="text-xs font-semibold text-emerald-800">{NIVEL_ROTULO[nivel]} · {no.niveis[nivel]}</p>
                {(no.modelos[nivel] || []).map((m) => (
                  <p key={m.chave} className="mt-1 text-xs text-stone-600"><strong>{m.chave}</strong> — {m.enunciado}…</p>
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
