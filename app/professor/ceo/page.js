'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../lib/apiFetch';

const CORES = ['#047857', '#0f766e', '#65a30d', '#ca8a04', '#b45309', '#be123c', '#7c3aed', '#2563eb', '#0891b2', '#4d7c0f', '#a16207', '#9f1239'];
const NIVEL_ROTULO = { facil: 'Fácil', medio: 'Médio', avancado: 'Avançado', sem_classificacao: 'Sem classificação' };

function fatias(filhos) {
  const total = filhos.reduce((s, f) => s + f.total, 0) || 1;
  let angulo = -Math.PI / 2;
  return filhos.slice(0, 12).map((f, i) => {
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

  const filhos = (no.filhos || []).filter((f) => f.nome.toLowerCase().includes(busca.toLowerCase()));
  const pizza = fatias(filhos);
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

      <nav className="mt-4 flex flex-wrap gap-1 text-xs" aria-label="Caminho">
        <button onClick={() => setCaminho([])} className="rounded-full bg-emerald-700 px-3 py-1.5 font-semibold text-white">Todos os IFs</button>
        {caminho.map((nome, i) => (
          <button key={i} onClick={() => setCaminho(caminho.slice(0, i + 1))}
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
                    className="cursor-pointer hover:opacity-80" onClick={() => f.filhos?.length && setCaminho([...caminho, f.nome])}>
                    <title>{f.nome}: {f.total} ({f.pct}%)</title>
                  </path>
                ))}
              </svg>
              <ul className="min-w-44 flex-1 space-y-1 text-xs">
                {pizza.map((f) => (
                  <li key={f.nome}>
                    <button disabled={!f.filhos?.length} onClick={() => setCaminho([...caminho, f.nome])}
                      className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-stone-50 disabled:cursor-default">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: f.cor }} />
                      <span className="flex-1">{f.nome}</span><strong>{f.total}</strong><span className="text-stone-400">{f.pct}%</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="mt-2 text-xs text-stone-500">Nível mais específico: veja habilidade, raciocínio e questões modelo ao lado.</p>}
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar neste nível…"
            className="mt-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-xs" />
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
