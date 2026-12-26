'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import TextoFormatado from './TextoFormatado';
import ModeloRedacaoIFRN from './ModeloRedacaoIFRN';
import { apiFetch } from '../lib/apiFetch';
import { checagensDeterministicas, combinarRascunho } from '../lib/corretorRedacao';
import { chaveRascunho, lerRascunho, rascunhoMaisRecente, serializarRascunho, temConteudo } from '../lib/rascunhoRedacao';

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
  const [campos, setCampos] = useState({});
  const [salvoEm, setSalvoEm] = useState(null);
  const [salvoNaConta, setSalvoNaConta] = useState(false);
  const [restaurado, setRestaurado] = useState(false);
  const inputFoto = useRef(null);
  const userIdRef = useRef(null);
  const restaurandoRef = useRef(true);
  const textoRef = useRef('');
  textoRef.current = texto;
  const temaCodigo = String(tema?.prova_codigo || tema?.ano || 'tema');
  const chaveLocal = chaveRascunho(null, tema, tentativaId);

  // Restaura ao voltar: local primeiro (funciona sem internet), depois a
  // conta (migration 15); o mais recente vence, sem apagar o que está na tela.
  useEffect(() => {
    let vivo = true;
    (async () => {
      let local = null;
      try {
        local = lerRascunho(window.localStorage.getItem(chaveLocal))
          || lerRascunho(window.localStorage.getItem(
            `redacao-rascunho-${tema?.instituto || 'IFRN'}-${tema?.ano || 'tema'}-${tentativaId || 'treino'}`));
      } catch {}
      if (vivo && temConteudo(local)) {
        setTexto(local.texto); setCampos(local.campos); setRestaurado(true);
        if (local.atualizadoEm) setSalvoEm(local.atualizadoEm);
      }
      try {
        const { data: sessao } = await supabase.auth.getSession();
        userIdRef.current = sessao?.session?.user?.id || null;
        if (userIdRef.current) {
          const { data } = await supabase.from('redacoes_rascunhos').select('*')
            .eq('user_id', userIdRef.current).eq('instituto', tema?.instituto || 'IFRN')
            .eq('tema_codigo', temaCodigo).eq('tentativa_codigo', tentativaId || 'treino')
            .maybeSingle();
          const servidor = lerRascunho(data);
          const escolhido = rascunhoMaisRecente(local, servidor);
          if (vivo && servidor && escolhido === servidor && temConteudo(servidor)
            && (textoRef.current === '' || textoRef.current === (local?.texto || ''))) {
            setTexto(servidor.texto); setCampos(servidor.campos);
            setRestaurado(true); setSalvoEm(servidor.atualizadoEm); setSalvoNaConta(true);
          }
        }
      } catch { /* sem migration 15/internet: fica o rascunho local */ }
      restaurandoRef.current = false;
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveLocal]);

  // Autosave: local na hora (debounce curto) e na conta em seguida, se der.
  useEffect(() => {
    if (restaurandoRef.current || entregue) return;
    const atualizadoEm = Date.now();
    const tLocal = setTimeout(() => {
      try {
        window.localStorage.setItem(chaveLocal, serializarRascunho({ texto, campos, atualizadoEm }));
        setSalvoEm(atualizadoEm);
      } catch {}
    }, 600);
    const tConta = setTimeout(async () => {
      if (!userIdRef.current || !navigator.onLine) { setSalvoNaConta(false); return; }
      try {
        const { error } = await supabase.from('redacoes_rascunhos').upsert({
          user_id: userIdRef.current, instituto: tema?.instituto || 'IFRN',
          tema_codigo: temaCodigo, tentativa_codigo: tentativaId || 'treino',
          texto, campos, atualizado_em: atualizadoEm,
        }, { onConflict: 'user_id,instituto,tema_codigo,tentativa_codigo' });
        setSalvoNaConta(!error);
      } catch { setSalvoNaConta(false); }
    }, 2500);
    return () => { clearTimeout(tLocal); clearTimeout(tConta); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto, campos, chaveLocal, entregue]);

  // Sair/fechar aba: grava local de forma síncrona, sem depender de internet.
  useEffect(() => {
    const gravar = () => {
      if (entregue) return;
      try {
        window.localStorage.setItem(chaveLocal,
          serializarRascunho({ texto, campos, atualizadoEm: Date.now() }));
      } catch {}
    };
    window.addEventListener('beforeunload', gravar);
    document.addEventListener('visibilitychange', gravar);
    return () => {
      window.removeEventListener('beforeunload', gravar);
      document.removeEventListener('visibilitychange', gravar);
    };
  }, [texto, campos, chaveLocal, entregue]);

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


  // Bug corrigido: montar o esqueleto substituía o editor inteiro (setTexto
  // direto) e apagava a redação já escrita — pior com campos vazios.
  function montarRascunho(esqueleto) {
    if (!String(esqueleto || '').trim()) return;
    if (!texto.trim()) { setTexto(combinarRascunho(texto, esqueleto, 'anexar')); return; }
    const anexar = window.confirm(
      'Você já tem texto no editor.\n\nOK = anexar o esqueleto ao final, preservando sua redação.\nCancelar = escolher se quer substituir ou manter como está.'
    );
    if (anexar) { setTexto(combinarRascunho(texto, esqueleto, 'anexar')); return; }
    const substituir = window.confirm(
      'Substituir sua redação atual pelo esqueleto? O texto atual fica salvo como cópia de segurança neste aparelho.'
    );
    if (!substituir) return;
    try { window.localStorage.setItem(`${chaveLocal}-backup`, texto); } catch {}
    setTexto(combinarRascunho(texto, esqueleto, 'substituir'));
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
      try { window.localStorage.removeItem(chaveLocal); } catch {}
      if (userIdRef.current) {
        supabase.from('redacoes_rascunhos').delete()
          .eq('user_id', userIdRef.current).eq('instituto', tema.instituto)
          .eq('tema_codigo', temaCodigo).eq('tentativa_codigo', tentativaId || 'treino')
          .then(() => {}, () => {});
      }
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

      <ModeloRedacaoIFRN tema={tema} onMontarTexto={montarRascunho} campos={campos} onCamposChange={setCampos} />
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
            placeholder="Escreva sua redação aqui. Salvamos automaticamente enquanto você escreve."
            className="w-full border border-stone-300 rounded-xl p-3 text-sm leading-relaxed"
          />
          <p className="text-xs text-stone-500 mt-1">{linhas} linha(s) digitadas · ~{checagensDeterministicas(texto, tema).linhasEstimadas} linhas manuscritas estimadas · {checagensDeterministicas(texto, tema).palavras} palavras · rascunho salvo automaticamente{salvoEm ? ` às ${new Date(salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}{salvoNaConta ? ' · na sua conta' : ' · neste aparelho'}{restaurado ? ' · rascunho restaurado' : ''}</p>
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
