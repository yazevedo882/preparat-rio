'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import TextoFormatado from './TextoFormatado';
import ModeloRedacaoIFRN from './ModeloRedacaoIFRN';
import { apiFetch } from '../lib/apiFetch';
import { checagensDeterministicas } from '../lib/corretorRedacao';

// Entrega de redação: digitada (rascunho automático local) ou foto manuscrita
// (bucket privado redacoes-alunos, pasta do próprio aluno). A entrega entra na
// fila "aguardando correção" — quem corrige e o prazo ainda são decisão da
// professora, por isso nenhuma nota automática é inventada aqui.
export default function RedacaoEntrega({ tema, tentativaId = null, simuladoId = null, onEntregue }) {
  const [forma, setForma] = useState('digitada');
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState(null);
  const [previa, setPrevia] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [entregue, setEntregue] = useState(null);
  const [correcao, setCorrecao] = useState(null);
  const [corrigindo, setCorrigindo] = useState(false);
  const inputFoto = useRef(null);
  const chaveRascunho = `redacao-rascunho-${tema?.instituto || 'IFRN'}-${tema?.ano || 'tema'}-${tentativaId || 'treino'}`;

  useEffect(() => {
    try {
      const salvo = window.localStorage.getItem(chaveRascunho);
      if (salvo) setTexto(salvo);
    } catch {}
  }, [chaveRascunho]);

  useEffect(() => {
    try {
      if (texto) window.localStorage.setItem(chaveRascunho, texto);
    } catch {}
  }, [texto, chaveRascunho]);

  if (!tema) return null;

  const linhas = texto.trim() ? texto.trim().split('\n').length : 0;
  const minimo = tema.limiteLinhas?.minimo_para_correcao || 9;

  function escolherFoto(arquivo) {
    setErro('');
    if (!arquivo) return;
    if (!/^image\/(jpeg|png|webp)$/.test(arquivo.type)) {
      setErro('Envie uma foto JPG, PNG ou WebP da redação manuscrita.');
      return;
    }
    if (arquivo.size > 10 * 1024 * 1024) {
      setErro('Foto acima de 10 MB. Tire outra foto ou reduza o arquivo.');
      return;
    }
    setFoto(arquivo);
    setPrevia(URL.createObjectURL(arquivo));
  }

  async function entregar() {
    setErro('');
    if (forma === 'digitada' && !texto.trim()) {
      if (!window.confirm('Entregar a redação em branco? Na prova oficial, redação em branco recebe nota zero.')) return;
    }
    if (forma === 'digitada' && texto.trim() && linhas < minimo) {
      if (!window.confirm(`Seu texto tem ${linhas} linha(s). No edital, só é corrigida redação com mais de 8 linhas autorais. Entregar mesmo assim?`)) return;
    }
    if (forma === 'foto' && !foto) {
      setErro('Escolha a foto da redação manuscrita antes de entregar.');
      return;
    }
    setEnviando(true);
    try {
      let fotoPath = null;
      if (forma === 'foto') {
        const { data: sessao } = await supabase.auth.getSession();
        const userId = sessao?.session?.user?.id;
        if (!userId) throw new Error('Faça login para entregar a redação.');
        const ext = foto.name.split('.').pop().toLowerCase();
        fotoPath = `${userId}/${Date.now()}-${tema.ano}.${ext}`;
        const { error: erroUpload } = await supabase.storage
          .from('redacoes-alunos')
          .upload(fotoPath, foto, { upsert: false, contentType: foto.type });
        if (erroUpload) throw erroUpload;
      }
      const { data, error } = await supabase.rpc('registrar_redacao', {
        p_instituto: tema.instituto,
        p_tema_ano: tema.ano,
        p_forma: forma,
        p_texto: forma === 'digitada' ? texto : null,
        p_foto_path: fotoPath,
        p_tentativa_id: tentativaId,
        p_simulado_id: simuladoId,
      });
      if (error) throw error;
      setEntregue(data);
      if (forma === 'digitada' && texto.trim() && data?.id) {
        setCorrigindo(true);
        try {
          const r = await apiFetch('/api/corrigir-redacao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redacao_id: data.id }) });
          setCorrecao(await r.json());
        } catch { setCorrecao({ mensagem: 'Correção automática indisponível agora. Fila de revisão humana mantida.' }); }
        setCorrigindo(false);
      }
      try { window.localStorage.removeItem(chaveRascunho); } catch {}
      if (onEntregue) onEntregue(data);
    } catch (e) {
      const msg = e.message || '';
      setErro(/registrar_redacao|redacoes|bucket|schema cache/i.test(msg)
        ? 'Redação ainda não ativada no banco. A migration 12 precisa ser aplicada e testada antes da liberação.'
        : msg || 'Não foi possível entregar a redação.');
    }
    setEnviando(false);
  }

  if (entregue) {
    return (
      <section className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-sm space-y-1">
        <p className="font-semibold text-emerald-900">Redação entregue ({forma === 'foto' ? 'foto' : 'digitada'}).</p>
        <p className="text-emerald-800">Status: aguardando revisão humana{corrigindo ? ' · gerando correção assistida por IA...' : ''}.</p>
        {correcao?.mensagem && <p className="text-emerald-800">{correcao.mensagem}</p>}
        {correcao?.correcao && (
          <div className="text-emerald-900 space-y-2 pt-2">
            <p className="font-semibold">Nota preliminar da IA: {correcao.correcao.notaPreliminar} ± {correcao.correcao.faixaConfianca} — {correcao.correcao.rotulo}</p>
            {correcao.correcao.criterios.map((c) => (
              <p key={c.id}><strong>{c.nome}: {c.nota}/{c.maximo}</strong>{c.evidencia ? ` · “${c.evidencia}”` : ''}{c.feedback ? ` · ${c.feedback}` : ''}</p>
            ))}
            {correcao.correcao.feedback.noModelo.map((f) => <p key={f}>No modelo: {f}</p>)}
            {correcao.correcao.feedback.faltou.map((f) => <p key={f}>Faltou: {f}</p>)}
            {correcao.correcao.feedback.comoFicaria && <p>Como ficaria: {correcao.correcao.feedback.comoFicaria}</p>}
            {correcao.correcao.alertas.map((a) => <p key={a.codigo + a.mensagem} className="text-red-700">{a.mensagem}</p>)}
            {correcao.correcao.revisaoHumanaObrigatoria && <p>Este caso vai para revisão humana antes da nota final.</p>}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="border border-stone-200 rounded-xl p-4 space-y-4">
      <div>
        <p className="text-xs uppercase tracking-wider text-stone-500">Produção textual · {tema.instituto} {tema.ano} · {tema.genero}</p>
        <p className="text-sm font-semibold text-slate-900 mt-1"><TextoFormatado texto={tema.tema} /></p>
        <p className="text-sm text-stone-700 mt-2 whitespace-pre-wrap"><TextoFormatado texto={tema.proposta} /></p>
        <p className="text-xs text-stone-500 mt-2">
          Tempo total da prova (objetivas + redação): {tema.tempoTotalMin} min, pelo edital {tema.edital}.
          {tema.limiteLinhas?.minimo_texto ? ` ${tema.limiteLinhas.minimo_texto}` : ''}
        </p>
      </div>

      <ModeloRedacaoIFRN tema={tema} onMontarTexto={setTexto} />
      <div className="flex gap-2">
        <button onClick={() => setForma('digitada')} className={`px-4 py-2 rounded-lg text-sm border ${forma === 'digitada' ? 'bg-emerald-700 text-white border-emerald-700' : 'border-stone-300'}`}>Digitar no site</button>
        <button onClick={() => setForma('foto')} className={`px-4 py-2 rounded-lg text-sm border ${forma === 'foto' ? 'bg-emerald-700 text-white border-emerald-700' : 'border-stone-300'}`}>Anexar foto</button>
      </div>

      {forma === 'digitada' ? (
        <div>
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={14}
            placeholder="Escreva sua redação aqui. O rascunho é salvo automaticamente neste aparelho."
            className="w-full border border-stone-300 rounded-xl p-3 text-sm leading-relaxed"
          />
          <p className="text-xs text-stone-500 mt-1">{linhas} linha(s) digitadas · ~{checagensDeterministicas(texto, tema).linhasEstimadas} linhas manuscritas estimadas · {checagensDeterministicas(texto, tema).palavras} palavras · rascunho salvo automaticamente</p>
        </div>
      ) : (
        <div className="space-y-2">
          <input ref={inputFoto} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={(e) => escolherFoto(e.target.files?.[0])} />
          <button onClick={() => inputFoto.current?.click()} className="border border-stone-300 rounded-lg px-4 py-2 text-sm">
            {foto ? 'Trocar foto' : 'Escolher foto da redação'}
          </button>
          {previa && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previa} alt="Prévia da foto da redação manuscrita" className="max-w-full rounded-lg border border-stone-200" />
          )}
          <p className="text-xs text-stone-500">Confira se a foto está legível, sem sombra e com a página inteira. A foto fica privada: só você e a equipe veem.</p>
        </div>
      )}

      {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3">{erro}</p>}
      <button onClick={entregar} disabled={enviando} className="bg-emerald-700 text-white rounded-lg px-5 py-2 text-sm font-semibold disabled:opacity-50">
        {enviando ? 'Entregando...' : 'Entregar redação'}
      </button>
    </section>
  );
}
