'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Prova from './Prova';
import { CORES } from '../lib/cronograma';
import { supabase } from '../lib/supabaseClient';

const iso = (d) => d.toLocaleDateString('sv');

export function ler(chave, padrao) {
  try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; }
}
function local(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch {}
}
// Grava no aparelho e na conta (tabela qif_estudos), em ordem
let pendente = Promise.resolve();
export function gravar(chave, valor) {
  local(chave, valor);
  const [, coluna, userId] = chave.match(/^qif-(agenda|continuar)-(.+)$/);
  pendente = pendente
    .then(() => supabase.from('qif_estudos').upsert({ user_id: userId, [coluna]: valor }))
    .then(({ error }) => { if (error) console.error(error.message); })
    .catch(console.error);
}

const titulo = 'font-serif text-2xl font-medium';
const acao = 'text-sm font-semibold text-emerald-700';

export default function Espaco({ userId, onRetomar, onProvas, onQuestoes }) {
  const chave = `qif-agenda-${userId}`;
  const [agenda, setAgenda] = useState(() => ler(chave, []));
  const [salva, setSalva] = useState(() => ler(`qif-continuar-${userId}`, null));
  const [hoje] = useState(() => new Date());
  const [mes, setMes] = useState(() => new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [dia, setDia] = useState(() => iso(hoje));
  const [texto, setTexto] = useState('');

  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    pendente
      .then(() => supabase.from('qif_estudos').select('agenda, continuar').eq('user_id', userId).maybeSingle())
      .then(({ data }) => {
        if (data) {
          setAgenda(data.agenda);
          setSalva(data.continuar);
          local(chave, data.agenda);
          local(`qif-continuar-${userId}`, data.continuar);
        }
        setCarregado(true);
      });
  }, [userId, chave]);

  function salvarAgenda(nova) {
    setAgenda(nova);
    gravar(chave, nova);
  }

  const inicio = (mes.getDay() + 6) % 7; // semana começa na segunda
  const total = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
  const dias = Array.from({ length: total }, (_, i) => iso(new Date(mes.getFullYear(), mes.getMonth(), i + 1)));
  const doDia = agenda.filter((a) => a.data === dia);

  const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - ((hoje.getDay() + 6) % 7));
  const domingo = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 6);
  const semana = agenda.filter((a) => a.data >= iso(segunda) && a.data <= iso(domingo));
  const feitas = semana.filter((a) => a.feita).length;

  function adicionar() {
    if (!carregado || !texto.trim()) return;
    salvarAgenda([...agenda, { id: Date.now(), data: dia, texto: texto.trim(), feita: false }]);
    setTexto('');
  }
  const mudarMes = (n) => setMes(new Date(mes.getFullYear(), mes.getMonth() + n, 1));

  return (
    <div className="mt-5 space-y-5">
      <Prova userId={userId} />
      {salva && (
        <section className="card flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={titulo}>Continue de onde parou</h2>
            <p className="text-sm text-stone-500">{salva.nome} · questão {salva.indice + 1} de {salva.ids.length}</p>
          </div>
          <button onClick={() => onRetomar(salva)} className={acao}>Retomar →</button>
        </section>
      )}

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className={titulo}>Seu calendário</h2>
          <div className="flex items-center gap-2 text-sm">
            <button onClick={() => mudarMes(-1)} aria-label="Mês anterior" className="px-3 py-1 border border-stone-200 rounded-lg">‹</button>
            <span className="font-semibold capitalize">{mes.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</span>
            <button onClick={() => mudarMes(1)} aria-label="Próximo mês" className="px-3 py-1 border border-stone-200 rounded-lg">›</button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => <span key={d} className="text-xs text-stone-500 py-1">{d}</span>)}
          {Array.from({ length: inicio }, (_, i) => <span key={`v${i}`} />)}
          {dias.map((d, i) => (
            <button key={d} onClick={() => setDia(d)} aria-pressed={d === dia}
              className={`h-11 rounded-lg border ${d === dia ? 'border-emerald-700 bg-emerald-50' : 'border-transparent'} ${d === iso(hoje) ? 'font-bold text-emerald-700' : ''}`}>
              {i + 1}
              <span className="block mx-auto w-1.5 h-1.5 rounded-full" style={{ background: agenda.filter((a) => a.data === d).map((a) => CORES[a.area] || '#1A4332')[0] }} />
            </button>
          ))}
        </div>
        <div className="border-t border-stone-200 mt-3 pt-3 space-y-2">
          <p className="text-sm font-semibold">{new Date(`${dia}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          {doDia.map((a) => (
            <div key={a.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={a.feita} aria-label={`Concluir ${a.texto}`}
                disabled={!carregado} onChange={() => salvarAgenda(agenda.map((x) => x.id === a.id ? { ...x, feita: !x.feita } : x))} />
              <Link href="/desempenho" className={`flex-1 rounded-lg px-2 py-1 text-white ${a.feita ? 'line-through opacity-50' : ''}`} style={{ background: CORES[a.area] || '#1A4332' }}>{a.texto}</Link>
              <button disabled={!carregado} onClick={() => salvarAgenda(agenda.filter((x) => x.id !== a.id))} aria-label={`Excluir ${a.texto}`} className="px-2 text-stone-500">×</button>
            </div>
          ))}
          <div className="flex gap-2">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && adicionar()}
              placeholder="Nova atividade neste dia" aria-label="Nova atividade"
              className="flex-1 min-w-0 border border-stone-200 rounded-lg px-3 py-2 text-sm" />
            <button onClick={adicionar} className="bg-emerald-700 text-white text-sm font-semibold px-4 rounded-lg">Adicionar</button>
          </div>
        </div>
      </section>

      <section>
        <h2 className={`${titulo} mb-3`}>Meu espaço</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <button onClick={onQuestoes} className="rounded-2xl bg-[#EAF0FD] p-4 text-left"><b className="block">Questões</b><span className={acao}>Montar lista</span></button>
          <button onClick={onProvas} className="rounded-2xl bg-[#F1EBFC] p-4 text-left"><b className="block">Provas</b><span className={acao}>Ver provas</span></button>
          <Link href="/analise-erros" className="rounded-2xl bg-[#FDF2E3] p-4"><b className="block">Análise de prova</b><span className={acao}>Analisar erros</span></Link>
        </div>
      </section>

      <section className="rounded-2xl bg-emerald-50 border border-stone-200 p-5">
        <h2 className={titulo}>Ritmo da semana</h2>
        <p className="text-sm text-stone-600 mb-2"><b className="text-3xl text-emerald-700">{feitas}</b> de {semana.length} atividades concluídas</p>
        <div className="h-2 rounded-full bg-stone-200"><div className="h-2 rounded-full bg-emerald-700" style={{ width: `${semana.length ? (feitas / semana.length) * 100 : 0}%` }} /></div>
      </section>
    </div>
  );
}
