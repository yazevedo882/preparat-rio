'use client';

import { useEffect, useState } from 'react';
import Header from '../../../components/Header';
import { useAuth } from '../../AuthProvider';
import { supabase } from '../../../lib/supabaseClient';
import { ehEquipe } from '../../../lib/acesso';
import TextoFormatado from '../../../components/TextoFormatado';

// Área da professora: redações RECEBIDAS dos alunos.
// Ela não envia redação aqui; registra nota/comentário e vê o histórico.
// Quem corrige e em que prazo ainda é decisão dela: sem prazo prometido.
export default function RedacoesProfessora() {
  const { user, profile, acesso, loading } = useAuth();
  const [fila, setFila] = useState([]);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [notas, setNotas] = useState({});
  const [comentarios, setComentarios] = useState({});
  const [fotos, setFotos] = useState({});
  const [temas, setTemas] = useState([]);
  const [filtroTema, setFiltroTema] = useState('TODOS');

  const equipe = ehEquipe(acesso, profile);

  async function carregar() {
    const { data, error } = await supabase.rpc('fila_redacoes');
    if (error) {
      setErro(/fila_redacoes|schema cache/i.test(error.message || '')
        ? 'Redação ainda não ativada no banco. A migration 12 precisa ser aplicada e testada antes.'
        : error.message);
      return;
    }
    const itens = Array.isArray(data) ? data : [];
    setFila(itens);
    // Pré-preenche feedback já dado (histórico editável).
    setNotas(Object.fromEntries(itens.map((i) => [i.id, i.nota ?? ''])));
    setComentarios(Object.fromEntries(itens.map((i) => [i.id, i.comentario || ''])));
  }

  useEffect(() => {
    if (loading) return;
    if (!user) { window.location.href = '/login'; return; }
    if (!equipe) { window.location.href = '/redacao'; return; }
    carregar();
    // Temas do banco (17 IFRN + 2 IFRJ): só a professora lista todos;
    // aluno só vê o tema dentro do simulado iniciado / no histórico.
    supabase.from('redacoes_temas').select('*')
      .order('instituto', { ascending: true }).order('ano', { ascending: false })
      .then(({ data, error }) => {
        if (!error) setTemas(Array.isArray(data) ? data : []);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, equipe]);

  async function verFoto(item) {
    const { data, error } = await supabase.storage.from('redacoes-alunos').createSignedUrl(item.foto_path, 600);
    if (error) { setErro(error.message); return; }
    setFotos((atual) => ({ ...atual, [item.id]: data.signedUrl }));
  }

  async function corrigir(item) {
    setErro(''); setSucesso('');
    const nota = notas[item.id] === '' || notas[item.id] === undefined ? null : Number(notas[item.id]);
    const { error } = await supabase.rpc('corrigir_redacao', {
      p_redacao_id: item.id,
      p_nota: nota,
      p_comentario: comentarios[item.id] || null,
    });
    if (error) { setErro(error.message); return; }
    setSucesso('Feedback registrado. O aluno vê nota e comentário na aba Redação dele.');
    carregar();
  }

  if (loading) return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando redações recebidas...</p></main>;

  const aguardando = fila.filter((i) => !i.status || i.status === 'aguardando_correcao');
  const corrigidas = fila.filter((i) => i.status === 'corrigida');

  function cartao(item) {
    return (
      <section key={item.id} className="card mb-4 space-y-3">
        <p className="text-sm font-semibold text-slate-900">
          {item.aluno_nome || 'Aluno'} · {item.instituto} {item.tema_ano} · {item.forma}
          {item.entregue_em ? ` · entregue em ${new Date(item.entregue_em).toLocaleDateString('pt-BR')}` : ''}
        </p>
        <p className="text-xs uppercase tracking-wider text-stone-500">
          {item.status === 'corrigida'
            ? `Corrigida${item.corrigido_em ? ` em ${new Date(item.corrigido_em).toLocaleDateString('pt-BR')}` : ''} · nota ${item.nota ?? '—'}`
            : 'Aguardando correção'}
        </p>
        {item.nota_preliminar_ia != null && (
          <div className="text-sm bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1">
            <p className="font-semibold">Preliminar IA: {item.nota_preliminar_ia}{item.revisao_humana_obrigatoria ? ' · revisão humana obrigatória' : ''}</p>
            {(item.correcao_ia?.criterios || []).map((c) => <p key={c.id}>{c.nome}: {c.nota}/{c.maximo}{c.feedback ? ` · ${c.feedback}` : ''}</p>)}
            {(item.correcao_ia?.alertas || []).map((a) => <p key={a.codigo + a.mensagem} className="text-red-700">{a.mensagem}</p>)}
          </div>
        )}
        {item.forma === 'digitada' && <p className="text-sm whitespace-pre-wrap bg-stone-50 border border-stone-200 rounded-xl p-4">{item.texto}</p>}
        {item.forma === 'foto' && !fotos[item.id] && (
          <button onClick={() => verFoto(item)} className="border rounded-lg px-4 py-2 text-sm">Ver foto (link privado, 10 min)</button>
        )}
        {fotos[item.id] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fotos[item.id]} alt="Foto da redação do aluno" className="max-w-full rounded-lg border border-stone-200" />
        )}
        <div className="flex flex-wrap gap-2">
          <input type="number" min="0" max="100" placeholder="Nota 0-100" value={notas[item.id] ?? ''} onChange={(e) => setNotas({ ...notas, [item.id]: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-32" />
          <input type="text" placeholder="Feedback para o aluno" value={comentarios[item.id] || ''} onChange={(e) => setComentarios({ ...comentarios, [item.id]: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2 text-sm flex-1" />
          <button onClick={() => corrigir(item)} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold">
            {item.status === 'corrigida' ? 'Atualizar feedback' : 'Registrar correção'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Redações recebidas</h1>
        <p className="text-sm text-stone-600 mb-5">Redações enviadas pelos alunos. Aqui você corrige e deixa o feedback que aparece na aba Redação do aluno. Correção assistida por IA gera nota preliminar nas faixas oficiais; casos com alerta/confiança baixa/extremos vêm marcados para revisão humana (meta do piloto: até 2 dias úteis, só exceções + amostra). Nota final é a sua.</p>
        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}
        {sucesso && <p className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-xl p-3 mb-4">{sucesso}</p>}
        {equipe && aguardando.length === 0 && !erro && <section className="card text-sm mb-4">Nenhuma redação aguardando correção.</section>}
        {aguardando.map(cartao)}
        <h2 className="font-serif text-2xl font-medium text-[#162921] mt-8 mb-3">
          Temas de redação no banco ({temas.length})
        </h2>
        <p className="text-sm text-stone-600 mb-4">
          {temas.filter((t) => t.instituto === 'IFRN').length} do IFRN ·{' '}
          {temas.filter((t) => t.instituto === 'IFRJ').length} do IFRJ. Só você vê esta lista:
          para o aluno, o tema é surpresa dentro do simulado cronometrado.
        </p>
        <div className="flex gap-2 mb-4">
          {['TODOS', 'IFRN', 'IFRJ'].map((f) => (
            <button key={f} onClick={() => setFiltroTema(f)}
              className={`px-4 py-2 rounded-lg text-sm border ${filtroTema === f ? 'bg-emerald-700 text-white border-emerald-700' : 'border-stone-300'}`}>
              {f === 'TODOS' ? 'Todos' : f}
            </button>
          ))}
        </div>
        <section className="card space-y-3 mb-4">
          {temas.length === 0 && <p className="text-sm text-stone-600">Nenhum tema carregado do banco.</p>}
          {temas.filter((t) => filtroTema === 'TODOS' || t.instituto === filtroTema).map((t) => (
            <details key={`${t.instituto}-${t.prova_codigo || t.ano}`} className="border-b border-stone-100 pb-3">
              <summary className="cursor-pointer text-sm">
                <strong>{t.instituto} {t.prova_codigo || t.ano}</strong>
                {t.genero ? ` · ${t.genero}` : ''}
                <span className="block text-stone-700 mt-1"><TextoFormatado texto={t.tema || ''} /></span>
                <span className="block text-xs text-stone-500 mt-1">
                  {t.edital ? `Edital ${t.edital} · ` : ''}
                  {t.tempo_total_min ? `tempo total ${t.tempo_total_min} min · ` : ''}
                  amostra nota máxima: pendente de fonte oficial
                </span>
              </summary>
              {t.proposta && (
                <p className="text-sm text-stone-700 whitespace-pre-wrap mt-2">
                  <TextoFormatado texto={t.proposta} />
                </p>
              )}
              {(t.textos_motivadores || t.motivadores) && (
                <p className="text-sm text-stone-600 whitespace-pre-wrap mt-2">
                  <TextoFormatado texto={String(t.textos_motivadores || t.motivadores)} />
                </p>
              )}
              {Array.isArray(t.criterios) && t.criterios.length > 0 && (
                <ul className="list-disc pl-5 text-sm text-stone-600 mt-2">
                  {t.criterios.map((c) => <li key={String(c)}>{String(c)}</li>)}
                </ul>
              )}
            </details>
          ))}
        </section>

        {corrigidas.length > 0 && (
          <>
            <h2 className="font-serif text-2xl font-medium text-[#162921] mt-8 mb-3">Histórico de feedback</h2>
            <p className="text-sm text-stone-600 mb-4">Redações já corrigidas. Nota e comentário podem ser ajustados; o aluno vê a versão atual.</p>
            {corrigidas.map(cartao)}
          </>
        )}
      </div>
    </main>
  );
}
