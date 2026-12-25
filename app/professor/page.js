'use client';

import { useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../AuthProvider';
import { apiFetch } from '../../lib/apiFetch';
import { supabase } from '../../lib/supabaseClient';
import LiberarAcesso from '../../components/LiberarAcesso';
import PedidosUpgradeProfessora from '../../components/PedidosUpgradeProfessora';
import SimuladosProfessora from '../../components/SimuladosProfessora';

// Remove acentos e caracteres especiais do nome do arquivo para não quebrar o upload no Supabase Storage
function sanitizeFileName(fileName) {
  return fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9.\-_]/g, '-')
    .toLowerCase();
}

const MAX_IMAGENS_POR_QUESTAO = 3;

// Chaves usadas no localStorage para manter o job de extração em segundo plano
// e o rascunho das questões extraídas sobrevivendo a um refresh da página
const CHAVE_JOB_EXTRACAO = 'qif_job_extracao_id';
const CHAVE_RASCUNHO_LOTE = 'qif_rascunho_lote';
const CHAVE_RASCUNHO_GABARITO = 'qif_rascunho_gabarito';

const DIFICULDADES = [
  { value: '', label: '— não classificado —' },
  { value: 'Fácil', label: 'Fácil' },
  { value: 'Médio', label: 'Médio' },
  { value: 'Difícil', label: 'Difícil' },
];

const CAMPOS_VAZIOS = {
  instituto: '', ano: '', disciplina: '', assunto: '',
  enunciado: '', opcaoA: '', opcaoB: '', opcaoC: '', opcaoD: '', opcaoE: '',
  correta: 'A', explicacao: '', padrao: '', dificuldade: '', numOpcoes: 4,
  imagens: [], imagensPreview: [],
};

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-stone-100 flex items-start justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-4">
          <h1 className="font-mono text-2xl font-bold tracking-widest text-slate-900">QUESTÕES IF</h1>
          <p className="text-xs text-stone-500 mt-1">área do professor</p>
        </div>
        {children}
      </div>
    </div>
  );
}

// Componente de campo isolado para evitar bug de foco
function Campo({ label, valor, onChange, placeholder, textarea, type, rows }) {
  return (
    <div>
      <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">{label}</label>
      {textarea ? (
        <textarea
          value={valor}
          onChange={onChange}
          placeholder={placeholder}
          rows={rows || 3}
          className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 resize-y"
        />
      ) : (
        <input
          type={type || 'text'}
          value={valor}
          onChange={onChange}
          placeholder={placeholder}
          className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
        />
      )}
    </div>
  );
}

// Campo de múltiplas imagens (até 3), com preview e opção de remover cada uma
function CampoImagens({ imagens, imagensPreview, onAdicionar, onRemover }) {
  const cheio = (imagens?.length || 0) >= MAX_IMAGENS_POR_QUESTAO;
  return (
    <div>
      <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">
        Imagens (opcional — até {MAX_IMAGENS_POR_QUESTAO})
      </label>
      {!cheio && (
        <input
          type="file"
          accept="image/*"
          onChange={e => {
            const f = e.target.files?.[0];
            if (f) onAdicionar(f);
            e.target.value = '';
          }}
          className="w-full text-sm text-stone-600 border border-stone-300 rounded-lg p-2 bg-stone-50"
        />
      )}
      {cheio && <p className="text-xs text-stone-400">Limite de {MAX_IMAGENS_POR_QUESTAO} imagens atingido.</p>}
      {(imagensPreview?.length || 0) > 0 && (
        <div className="flex gap-2 flex-wrap mt-2">
          {imagensPreview.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt={`imagem ${i + 1}`} className="w-20 h-20 object-cover rounded-lg border border-stone-300" />
              <button
                type="button"
                onClick={() => onRemover(i)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 text-white text-xs leading-none flex items-center justify-center"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Formulário de revisão/edição de uma questão
function FormQuestao({ q, idx, total, onChange, onClassificar, classificando, padroesDisponiveis, permitirImagem }) {
  const letras = q.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];

  function adicionarImagem(file) {
    const atuais = q.imagens || [];
    if (atuais.length >= MAX_IMAGENS_POR_QUESTAO) return;
    onChange(idx, 'imagens', [...atuais, file]);
    onChange(idx, 'imagensPreview', [...(q.imagensPreview || []), URL.createObjectURL(file)]);
  }
  function removerImagem(i) {
    onChange(idx, 'imagens', (q.imagens || []).filter((_, ix) => ix !== i));
    onChange(idx, 'imagensPreview', (q.imagensPreview || []).filter((_, ix) => ix !== i));
  }

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl p-4 space-y-3">
      <div className="flex justify-between items-center">
        <span className="text-xs font-mono text-stone-400 uppercase">Questão {idx + 1} de {total}</span>
        <button
          onClick={() => onClassificar(idx)}
          disabled={classificando === idx}
          className="text-xs font-mono bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-lg disabled:opacity-50"
        >
          {classificando === idx ? 'Analisando...' : '✦ Reclassificar com IA'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Campo label="Instituto" valor={q.instituto} onChange={e => onChange(idx, 'instituto', e.target.value)} placeholder="Ex: IFSP" />
        <Campo label="Ano" type="number" valor={q.ano} onChange={e => onChange(idx, 'ano', e.target.value)} placeholder="Ex: 2024" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Disciplina" valor={q.disciplina} onChange={e => onChange(idx, 'disciplina', e.target.value)} placeholder="Ex: Matemática" />
        <Campo label="Assunto" valor={q.assunto} onChange={e => onChange(idx, 'assunto', e.target.value)} placeholder="Ex: Frações" />
      </div>
      <Campo label="Enunciado" textarea rows={8} valor={q.enunciado} onChange={e => onChange(idx, 'enunciado', e.target.value)} placeholder="Enunciado da questão (inclui texto de apoio, se houver)" />

      {permitirImagem && (
        <CampoImagens
          imagens={q.imagens}
          imagensPreview={q.imagensPreview}
          onAdicionar={adicionarImagem}
          onRemover={removerImagem}
        />
      )}

      <div>
        <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Alternativas</label>
        <div className="space-y-2">
          {letras.map(letra => (
            <div key={letra} className="flex items-center gap-2">
              <span className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-slate-900 text-slate-900 font-mono font-bold text-sm flex-shrink-0">{letra}</span>
              <input
                type="text"
                value={q[`opcao${letra}`] || ''}
                onChange={e => onChange(idx, `opcao${letra}`, e.target.value)}
                placeholder={`Alternativa ${letra}`}
                className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Alternativa correta</label>
        <select
          value={q.correta}
          onChange={e => onChange(idx, 'correta', e.target.value)}
          className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
        >
          {letras.map(l => <option key={l} value={l}>{l}</option>)}
        </select>
      </div>

      <Campo label="Explicação (opcional)" textarea valor={q.explicacao} onChange={e => onChange(idx, 'explicacao', e.target.value)} placeholder="Deixe em branco para a IA gerar" />

      <div className="border border-stone-200 rounded-xl p-3 space-y-2 bg-stone-50">
        <p className="text-xs font-mono uppercase tracking-wider text-stone-400">Classificação</p>
        {q.dicaIA && <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">💡 {q.dicaIA}</p>}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Padrão</label>
            <input
              list={`padroes-lista-${idx}`}
              value={q.padrao || ''}
              onChange={e => onChange(idx, 'padrao', e.target.value)}
              placeholder="— não classificado —"
              className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <datalist id={`padroes-lista-${idx}`}>
              {(padroesDisponiveis || []).map(p => <option key={p} value={p} />)}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Dificuldade</label>
            <select value={q.dificuldade} onChange={e => onChange(idx, 'dificuldade', e.target.value)} className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600">
              {DIFICULDADES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Professor() {
  const { user, profile, loading } = useAuth();

  // Modo: 'escolher' | 'manual' | 'texto' | 'pdf' | 'revisar' | 'editar'
  const [modo, setModo] = useState('escolher');
  const [form, setForm] = useState({ ...CAMPOS_VAZIOS });
  const [salvando, setSalvando] = useState(false);
  const [classificando, setClassificando] = useState(null);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  // Modo texto/pdf
  const [textoProva, setTextoProva] = useState('');
  const [arquivoPdf, setArquivoPdf] = useState(null);
  const [arquivosImagem, setArquivosImagem] = useState([]);  // múltiplas fotos
  const [extraindo, setExtraindo] = useState(false);
  const [etapaExtracao, setEtapaExtracao] = useState('');

  // Revisão em lote
  const [questoesLote, setQuestoesLote] = useState([]);
  const [indiceRevisao, setIndiceRevisao] = useState(0);
  const [salvandoLote, setSalvandoLote] = useState(false);
  const [gabarito, setGabarito] = useState('');

  // Editar questão já salva
  const [questoesSalvas, setQuestoesSalvas] = useState([]);
  const [buscandoSalvas, setBuscandoSalvas] = useState(false);
  const [questaoEditando, setQuestaoEditando] = useState(null);
  const [pastaSelecionada, setPastaSelecionada] = useState(null); // { instituto, ano } | null

  // Edição em lote (selecionar várias questões salvas e mudar ano/gabarito de todas de uma vez)
  const [selecionadas, setSelecionadas] = useState([]);
  const [novoAnoLote, setNovoAnoLote] = useState('');
  const [novaCorretaLote, setNovaCorretaLote] = useState('');
  const [aplicandoLote, setAplicandoLote] = useState(false);

  // Reclassificação automática em lote (disciplina + assunto) de todas as questões salvas
  const [reclassificando, setReclassificando] = useState(false);
  const [progressoReclassificacao, setProgressoReclassificacao] = useState('');

  // Biblioteca de padrões — vem do banco, cresce conforme a IA classifica
  const [padroesDisponiveis, setPadroesDisponiveis] = useState([]);

  // Busca padrões existentes ao carregar a tela
  useEffect(() => {
    supabase.from('padroes').select('nome').order('nome').then(({ data }) => {
      if (data) setPadroesDisponiveis(data.map(p => p.nome));
    });
  }, []);

  // Ao carregar a página: se havia uma extração em segundo plano em andamento
  // (ex: o professor saiu do app antes de terminar), retoma o acompanhamento dela.
  // Se não houver job ativo, mas houver um rascunho de revisão salvo, restaura ele.
  useEffect(() => {
    const jobIdSalvo = typeof window !== 'undefined' ? localStorage.getItem(CHAVE_JOB_EXTRACAO) : null;
    if (jobIdSalvo) {
      setExtraindo(true);
      setEtapaExtracao('Retomando extração em segundo plano...');
      setModo('texto');
      acompanharJob(jobIdSalvo);
      return;
    }
    const rascunhoSalvo = typeof window !== 'undefined' ? localStorage.getItem(CHAVE_RASCUNHO_LOTE) : null;
    if (rascunhoSalvo) {
      try {
        const lote = JSON.parse(rascunhoSalvo);
        if (Array.isArray(lote) && lote.length) {
          setQuestoesLote(lote.map(q => ({ ...q, imagens: [], imagensPreview: [] })));
          setIndiceRevisao(0);
          setGabarito(localStorage.getItem(CHAVE_RASCUNHO_GABARITO) || '');
          setModo('revisar');
          setSucesso('Rascunho de uma extração anterior foi restaurado. Imagens anexadas antes do refresh precisam ser reanexadas.');
        }
      } catch (e) { /* rascunho corrompido, ignora */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Salva o lote em revisão como rascunho a cada mudança, para sobreviver a um refresh da página.
  // Imagens (arquivos) não são salvas aqui — só são recuperáveis se o professor não recarregar a página.
  useEffect(() => {
    if (modo !== 'revisar' || typeof window === 'undefined') return;
    if (!questoesLote.length) return;
    const loteSemArquivos = questoesLote.map(({ imagens, imagensPreview, ...resto }) => resto);
    localStorage.setItem(CHAVE_RASCUNHO_LOTE, JSON.stringify(loteSemArquivos));
    localStorage.setItem(CHAVE_RASCUNHO_GABARITO, gabarito);
  }, [questoesLote, gabarito, modo]);

  function limparRascunho() {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(CHAVE_RASCUNHO_LOTE);
    localStorage.removeItem(CHAVE_RASCUNHO_GABARITO);
  }

  const atualizar = useCallback((campo, valor) => {
    setForm(f => ({ ...f, [campo]: valor }));
  }, []);

  const atualizarLote = useCallback((idx, campo, valor) => {
    setQuestoesLote(qs => qs.map((q, i) => i === idx ? { ...q, [campo]: valor } : q));
  }, []);

  if (loading) return <Shell><div className="bg-white border-2 border-slate-900 rounded-2xl p-5 text-sm text-stone-500">Carregando...</div></Shell>;

  if (!user) return (
    <Shell>
      <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
        <p className="text-sm text-stone-700 mb-4">Você precisa entrar com uma conta de professor aprovada.</p>
        <Link href="/login" className="w-full block text-center bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg">Entrar ▸</Link>
        <p className="text-xs text-stone-400 mt-3 text-center"><Link href="/" className="underline">◂ voltar</Link></p>
      </div>
    </Shell>
  );

  if (!profile?.is_professor) return (
    <Shell>
      <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
        <p className="text-sm font-bold text-slate-900 mb-2">Área restrita a professores aprovados</p>
        <p className="text-sm text-stone-700">{profile?.quer_ser_professor ? 'Seu pedido está aguardando aprovação. Você receberá acesso depois que um administrador aprovar sua conta.' : `Esta conta (${user.email}) não tem acesso de professor. Alunos não cadastram nem editam questões do banco.`}</p>
        <p className="text-xs text-stone-400 mt-4"><Link href="/" className="underline">◂ ir para minha área de aluno</Link></p>
      </div>
    </Shell>
  );

  // ── Classifica uma única questão com IA e devolve os dados (sem mexer no estado) ──
  async function buscarClassificacao(q) {
    if (!q.enunciado?.trim()) return null;
    try {
      const letras = q.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
      const opcoes = letras.map(l => q[`opcao${l}`]).filter(Boolean);
      const res = await apiFetch('/api/classificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enunciado: q.enunciado, opcoes, disciplina: q.disciplina, assunto: q.assunto }),
      });
      const data = await res.json();
      if (data.error) return null;
      return data;
    } catch (e) { return null; }
  }

  // ── Classifica automaticamente o lote inteiro, em blocos paralelos, sem exigir clique manual ──
  async function classificarLoteAutomaticamente(lote) {
    const TAMANHO_BLOCO = 4;
    const resultado = [...lote];
    const padroesNovos = [];

    for (let i = 0; i < resultado.length; i += TAMANHO_BLOCO) {
      setEtapaExtracao(`Classificando questões automaticamente... (${Math.min(i + TAMANHO_BLOCO, resultado.length)}/${resultado.length})`);
      const bloco = resultado.slice(i, i + TAMANHO_BLOCO);
      const respostas = await Promise.all(bloco.map(q => buscarClassificacao(q)));
      respostas.forEach((data, j) => {
        if (!data) return;
        const q = bloco[j];
        resultado[i + j] = {
          ...q,
          padrao: data.padrao || q.padrao,
          disciplina: q.disciplina?.trim() ? q.disciplina : (data.disciplina || q.disciplina),
          assunto: data.assunto || q.assunto,
          dificuldade: data.dificuldade || q.dificuldade,
          dicaIA: data.justificativa,
        };
        if (data.padrao_novo && data.padrao) padroesNovos.push(data.padrao);
      });
    }

    if (padroesNovos.length) {
      setPadroesDisponiveis(prev => {
        const novos = padroesNovos.filter(p => !prev.includes(p));
        return novos.length ? [...prev, ...novos].sort() : prev;
      });
    }

    return resultado;
  }

  // ── Classificar com IA (manual ou reclassificar item do lote) ──
  async function classificarComIA(idx) {
    const q = idx === 'manual' ? form : questoesLote[idx];
    if (!q.enunciado?.trim()) { setErro('Preencha o enunciado antes.'); return; }
    setClassificando(idx);
    setErro('');
    const data = await buscarClassificacao(q);
    if (!data) { setErro('Erro ao classificar com IA.'); setClassificando(null); return; }
    if (idx === 'manual') {
      setForm(f => ({
        ...f,
        padrao: data.padrao || f.padrao,
        disciplina: f.disciplina?.trim() ? f.disciplina : (data.disciplina || f.disciplina),
        assunto: f.assunto?.trim() ? f.assunto : (data.assunto || f.assunto),
        dificuldade: data.dificuldade || f.dificuldade,
        dicaIA: data.justificativa,
      }));
    } else {
      setQuestoesLote(qs => qs.map((item, i) => i === idx ? {
        ...item,
        padrao: data.padrao || item.padrao,
        disciplina: item.disciplina?.trim() ? item.disciplina : (data.disciplina || item.disciplina),
        assunto: item.assunto?.trim() ? item.assunto : (data.assunto || item.assunto),
        dificuldade: data.dificuldade || item.dificuldade,
        dicaIA: data.justificativa,
      } : item));
    }
    if (data.padrao_novo && data.padrao && !padroesDisponiveis.includes(data.padrao)) {
      setPadroesDisponiveis(prev => [...prev, data.padrao].sort());
    }
    setClassificando(null);
  }

  // ── Extrair questões de texto/imagem/PDF ──
  // Consulta periodicamente o status de um job de extração no servidor.
  // Roda em segundo plano — não depende do app continuar aberto/em primeiro plano,
  // já que quem faz o trabalho pesado é o servidor, não o navegador do professor.
  function acompanharJob(jobId) {
    const intervalo = setInterval(async () => {
      try {
        const res = await apiFetch(`/api/extrair-status?id=${jobId}`);
        const data = await res.json();
        if (data.error) {
          clearInterval(intervalo);
          localStorage.removeItem(CHAVE_JOB_EXTRACAO);
          setErro('Erro ao consultar extração: ' + data.error);
          setEtapaExtracao(''); setExtraindo(false);
          return;
        }
        if (data.status === 'erro') {
          clearInterval(intervalo);
          localStorage.removeItem(CHAVE_JOB_EXTRACAO);
          setErro('Erro ao extrair: ' + (data.erro || 'erro desconhecido'));
          setEtapaExtracao(''); setExtraindo(false);
          return;
        }
        if (data.status === 'concluido') {
          clearInterval(intervalo);
          localStorage.removeItem(CHAVE_JOB_EXTRACAO);
          const resultado = data.resultado;
          if (!resultado?.questoes?.length) {
            setErro('Nenhuma questão encontrada.');
            setEtapaExtracao(''); setExtraindo(false);
            return;
          }
          const loteBase = resultado.questoes.map(q => {
            const letras = q.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
            const obj = {
              ...CAMPOS_VAZIOS,
              instituto: resultado.instituto || '',
              ano: resultado.ano ? String(resultado.ano) : '',
              disciplina: resultado.disciplina || '',
              enunciado: q.enunciado || '',
              numOpcoes: q.numOpcoes || 4,
              correta: 'A',
              imagens: [],
              imagensPreview: [],
            };
            letras.forEach((l, i) => { obj[`opcao${l}`] = q.opcoes?.[i] || ''; });
            return obj;
          });
          setEtapaExtracao(`Classificando questões automaticamente... (0/${loteBase.length})`);
          const loteClassificado = await classificarLoteAutomaticamente(loteBase);
          setQuestoesLote(loteClassificado);
          setIndiceRevisao(0);
          setSucesso('');
          setModo('revisar');
          setEtapaExtracao(''); setExtraindo(false);
        }
        // status 'processando' -> continua esperando, não faz nada ainda
      } catch (e) {
        // falha pontual de rede ao consultar — tenta de novo na próxima batida do intervalo
      }
    }, 4000);
  }

  async function extrairQuestoes() {
    setExtraindo(true);
    setErro('');
    try {
      let body;
      if (arquivoPdf) {
        setEtapaExtracao('Enviando PDF...');
        const path = `${Date.now()}-${sanitizeFileName(arquivoPdf.name)}`;
        const { error: erroUpload } = await supabase.storage.from('provas-temp').upload(path, arquivoPdf, { contentType: arquivoPdf.type || 'application/pdf' });
        if (erroUpload) throw new Error(`Falha ao enviar PDF: ${erroUpload.message}`);
        body = { pdfPath: path };
      } else if (arquivosImagem.length > 0) {
        setEtapaExtracao(`Enviando ${arquivosImagem.length} foto(s)...`);
        const paths = [];
        for (const f of arquivosImagem) {
          const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizeFileName(f.name)}`;
          const { error: erroUpload } = await supabase.storage.from('provas-temp').upload(path, f, { contentType: f.type || 'image/jpeg' });
          if (erroUpload) throw new Error(`Falha ao enviar foto (${f.name}): ${erroUpload.message}`);
          paths.push(path);
        }
        body = { imagePaths: paths };
      } else if (textoProva.trim()) {
        body = { texto: textoProva };
      } else {
        setErro('Cole o texto da prova, envie um PDF ou foto(s).');
        setExtraindo(false);
        return;
      }

      setEtapaExtracao('Extraindo questões com IA (pode fechar o app, continua rodando)...');
      const res = await apiFetch('/api/extrair-iniciar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      localStorage.setItem(CHAVE_JOB_EXTRACAO, data.id);
      acompanharJob(data.id);
      // extraindo continua true e o polling acima cuida do resto — inclusive se o
      // professor sair da tela agora e voltar depois, o useEffect de retomada assume.
    } catch (e) {
      setErro('Erro ao extrair: ' + e.message);
      setEtapaExtracao(''); setExtraindo(false);
    }
  }

  // ── Aplicar gabarito ao lote ──
  function aplicarGabarito() {
    const letras = gabarito.toUpperCase().replace(/[^ABCDE]/g, '');
    setQuestoesLote(qs => qs.map((q, i) => letras[i] ? { ...q, correta: letras[i] } : q));
  }

  // ── Salvar questão manual ──
  async function salvarManual() {
    setErro(''); setSucesso('');
    const ano = Number(form.ano);
    if (!form.instituto.trim() || !form.disciplina.trim() || !form.assunto.trim() || !form.enunciado.trim()) { setErro('Preencha instituto, disciplina, assunto e enunciado.'); return; }
    if (!ano || ano < 1900 || ano > 2100) { setErro('Informe um ano válido.'); return; }
    const letras = form.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
    const opcoes = letras.map(l => form[`opcao${l}`]?.trim());
    if (opcoes.some(o => !o)) { setErro(`Preencha as ${letras.length} alternativas.`); return; }

    setSalvando(true);
    try {
      let imagens_urls = [];
      for (const img of (form.imagens || [])) {
        try {
          const nomeArquivo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizeFileName(img.name)}`;
          const { error: erroUpload } = await supabase.storage.from('imagens-questoes').upload(nomeArquivo, img);
          if (erroUpload) throw new Error(`Falha ao enviar imagem: ${erroUpload.message}`);
          const { data: urlData } = supabase.storage.from('imagens-questoes').getPublicUrl(nomeArquivo);
          imagens_urls.push(urlData.publicUrl);
        } catch (e) { throw e; }
      }
      const { data: inserida, error } = await supabase.from('questoes').insert({
        instituto: form.instituto.trim(), ano, disciplina: form.disciplina.trim(),
        assunto: form.assunto.trim(), enunciado: form.enunciado.trim(), opcoes,
        correta: form.correta, explicacao: form.explicacao.trim() || null,
        imagem_url: imagens_urls[0] || null,
        imagens_urls: imagens_urls.length ? imagens_urls : null,
        padrao: form.padrao || null, dificuldade: form.dificuldade || null,
      }).select('id').single();
      if (error) throw new Error(error.message);

      let msgProva = '';
      try {
        const res = await apiFetch('/api/vincular-prova', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instituto: form.instituto.trim(), ano, questao_ids: [inserida.id] }),
        });
        const data = await res.json();
        if (data.titulo) msgProva = ` Vinculada à prova: ${data.titulo}${data.criada ? ' (nova)' : ''}.`;
      } catch (e) { /* não bloqueia */ }

      setForm({ ...CAMPOS_VAZIOS });
      setSucesso('Questão salva com sucesso!' + msgProva);
    } catch (e) { setErro(e.message); }
    setSalvando(false);
  }

  // ── Salvar lote ──
  async function salvarLote() {
    setSalvandoLote(true); setErro('');
    let salvos = 0;
    let puladas = 0;
    let primeiroErro = '';
    const idsPorProva = {}; // agrupa questao_id por "instituto|ano"

    for (const q of questoesLote) {
      const ano = Number(q.ano);
      if (!q.instituto?.trim() || !q.disciplina?.trim() || !q.enunciado?.trim() || !ano) { puladas++; continue; }
      const letras = q.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
      const opcoes = letras.map(l => q[`opcao${l}`]?.trim()).filter(Boolean);
      if (opcoes.length < 4) { puladas++; continue; }

      // Sobe as imagens dessa questão (até 3), se o professor anexou alguma na revisão
      let imagens_urls = [];
      for (const img of (q.imagens || [])) {
        try {
          const nomeArquivo = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizeFileName(img.name)}`;
          const { error: erroUpload } = await supabase.storage.from('imagens-questoes').upload(nomeArquivo, img);
          if (!erroUpload) {
            const { data: urlData } = supabase.storage.from('imagens-questoes').getPublicUrl(nomeArquivo);
            imagens_urls.push(urlData.publicUrl);
          }
        } catch (e) { /* não bloqueia o salvamento da questão por causa da imagem */ }
      }

      const { data: inserida, error } = await supabase.from('questoes').insert({
        instituto: q.instituto.trim(), ano, disciplina: q.disciplina.trim(),
        assunto: q.assunto?.trim() || '', enunciado: q.enunciado.trim(), opcoes,
        correta: q.correta, explicacao: q.explicacao?.trim() || null,
        padrao: q.padrao || null, dificuldade: q.dificuldade || null,
        imagem_url: imagens_urls[0] || null,
        imagens_urls: imagens_urls.length ? imagens_urls : null,
      }).select('id').single();

      if (error || !inserida) { puladas++; if (error && !primeiroErro) primeiroErro = error.message; continue; }
      salvos++;

      const chave = `${q.instituto.trim()}|${ano}`;
      if (!idsPorProva[chave]) idsPorProva[chave] = { instituto: q.instituto.trim(), ano, ids: [] };
      idsPorProva[chave].ids.push(inserida.id);
    }

    // Auto-cria/vincula a prova para cada grupo instituto+ano encontrado
    let provasInfo = [];
    for (const chave in idsPorProva) {
      const grupo = idsPorProva[chave];
      try {
        const res = await apiFetch('/api/vincular-prova', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instituto: grupo.instituto, ano: grupo.ano, questao_ids: grupo.ids }),
        });
        const data = await res.json();
        if (data.titulo) provasInfo.push(`${data.titulo}${data.criada ? ' (nova)' : ''}`);
      } catch (e) { /* não bloqueia o salvamento das questões */ }
    }

    setSalvandoLote(false);
    const msgProvas = provasInfo.length ? ` Vinculadas à prova: ${provasInfo.join(', ')}.` : '';
    const msgPuladas = puladas > 0 ? ` ${puladas} questão(ões) pulada(s). ${primeiroErro ? 'Erro: ' + primeiroErro : 'Verifique instituto/ano/disciplina/alternativas.'}` : '';
    setSucesso(`${salvos} questão(ões) salva(s) com sucesso!${msgProvas}${msgPuladas}`);
    if (puladas === 0) {
      limparRascunho();
      setModo('escolher');
      setQuestoesLote([]);
    }
  }

  // ── Buscar questões salvas para editar (todas, sem limite, para agrupar em pastas por prova) ──
  async function buscarQuestoesSalvas() {
    setBuscandoSalvas(true);
    const { data } = await supabase.from('questoes').select('*').order('id', { ascending: false });
    setQuestoesSalvas(data || []);
    setBuscandoSalvas(false);
  }

  // ── Agrupa as questões salvas em "pastas" por instituto + ano ──
  function pastasDeQuestoes() {
    const grupos = {};
    for (const q of questoesSalvas) {
      const chave = `${q.instituto || '—'}|${q.ano || '—'}`;
      if (!grupos[chave]) grupos[chave] = { instituto: q.instituto, ano: q.ano, total: 0 };
      grupos[chave].total++;
    }
    return Object.values(grupos).sort((a, b) => (b.ano || 0) - (a.ano || 0) || String(a.instituto).localeCompare(String(b.instituto)));
  }

  // ── Reclassifica TODAS as questões já salvas no banco (disciplina + assunto),
  //     consolidando assuntos fragmentados em categorias mais amplas e reutilizáveis ──
  async function reclassificarTodasSalvas() {
    setReclassificando(true);
    setProgressoReclassificacao('Buscando questões...');
    setErro(''); setSucesso('');
    try {
      const { data: todas, error } = await supabase
        .from('questoes')
        .select('id, enunciado, opcoes, disciplina, assunto')
        .order('id');
      if (error) throw new Error(error.message);
      if (!todas?.length) { setSucesso('Nenhuma questão encontrada para reclassificar.'); setReclassificando(false); return; }

      const TAMANHO_BLOCO = 4;
      let feitas = 0;
      let atualizadas = 0;

      for (let i = 0; i < todas.length; i += TAMANHO_BLOCO) {
        const bloco = todas.slice(i, i + TAMANHO_BLOCO);
        await Promise.all(bloco.map(async (q) => {
          try {
            const res = await apiFetch('/api/classificar', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ enunciado: q.enunciado, opcoes: q.opcoes, disciplina: q.disciplina, assunto: q.assunto }),
            });
            const data = await res.json();
            if (data.error || !data.disciplina) return;
            await supabase.from('questoes').update({ disciplina: data.disciplina, assunto: data.assunto || q.assunto }).eq('id', q.id);
            atualizadas++;
          } catch (e) { /* pula essa questão, segue as outras */ }
        }));
        feitas += bloco.length;
        setProgressoReclassificacao(`Reclassificando... (${feitas}/${todas.length})`);
      }

      setSucesso(`${atualizadas} de ${todas.length} questão(ões) reclassificada(s) com sucesso.`);
      buscarQuestoesSalvas();
    } catch (e) {
      setErro('Erro ao reclassificar: ' + e.message);
    }
    setProgressoReclassificacao('');
    setReclassificando(false);
  }

  // ── Seleção múltipla na lista de questões salvas ──
  function alternarSelecao(id) {
    setSelecionadas(sel => sel.includes(id) ? sel.filter(s => s !== id) : [...sel, id]);
  }
  function selecionarTodas() {
    setSelecionadas(questoesSalvas.map(q => q.id));
  }
  function limparSelecao() {
    setSelecionadas([]);
    setNovoAnoLote('');
    setNovaCorretaLote('');
  }

  // ── Aplica ano e/ou gabarito a todas as questões selecionadas de uma vez ──
  async function aplicarEdicaoEmLote() {
    if (!selecionadas.length) return;
    if (!novoAnoLote && !novaCorretaLote) {
      setErro('Preencha o ano e/ou o gabarito que deseja aplicar às questões selecionadas.');
      return;
    }
    const selecionadasDetalhes = questoesSalvas.filter(q => selecionadas.includes(q.id));
    if (novaCorretaLote && selecionadasDetalhes.some(q => 'ABCDE'.indexOf(novaCorretaLote) >= (q.opcoes?.length || 0))) {
      setErro('Gabarito fora das alternativas de alguma questão selecionada (ex.: E em questão A-D).');
      return;
    }
    setAplicandoLote(true); setErro(''); setSucesso('');
    const camposParaAtualizar = {};
    if (novoAnoLote) camposParaAtualizar.ano = Number(novoAnoLote);
    if (novaCorretaLote) camposParaAtualizar.correta = novaCorretaLote;
    const { error } = await supabase.from('questoes').update(camposParaAtualizar).in('id', selecionadas);
    if (error) {
      setErro(error.message);
    } else {
      setSucesso(`${selecionadas.length} questão(ões) atualizada(s)!`);
      limparSelecao();
      buscarQuestoesSalvas();
    }
    setAplicandoLote(false);
  }

  // ── Salvar edição ──
  async function salvarEdicao() {
    if (!questaoEditando) return;
    setSalvando(true); setErro('');
    const q = questaoEditando;
    const letras = q.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
    const opcoes = letras.map(l => q[`opcao${l}`]?.trim()).filter(Boolean);
    const { error } = await supabase.from('questoes').update({
      instituto: q.instituto, ano: Number(q.ano), disciplina: q.disciplina,
      assunto: q.assunto, enunciado: q.enunciado, opcoes,
      correta: q.correta, explicacao: q.explicacao || null,
      padrao: q.padrao || null, dificuldade: q.dificuldade || null,
    }).eq('id', q.id);
    if (error) { setErro(error.message); } else { setSucesso('Questão atualizada!'); setQuestaoEditando(null); setModo('editar'); }
    setSalvando(false);
  }

  // ════════════════════════════════════════
  // TELAS
  // ════════════════════════════════════════

  // Tela: escolher modo
  if (modo === 'escolher') return (
    <Shell>
      <div className="bg-white border border-stone-200 rounded-2xl shadow-[0_2px_16px_rgba(0,0,0,0.03)] p-5">
        <div className="flex justify-between items-center mb-5">
          <Link href="/" className="text-xs text-stone-400 font-mono underline">◂ voltar</Link>
          <span className="text-xs font-mono text-stone-500 uppercase tracking-wider">Área do professor</span>
        </div>
        {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mb-4 text-xs text-emerald-700">{sucesso}</div>}
        <p className="text-[11px] font-mono uppercase tracking-widest text-stone-400 mb-2">Acesso do aluno</p>
        <Link href="/professor/trilha" className="block w-full text-left bg-emerald-700 text-white rounded-2xl p-4 mb-5 hover:bg-emerald-800 transition-colors duration-150">
          <p className="font-mono font-bold text-sm">🧭 Liberar trilha completa</p>
          <p className="text-xs text-emerald-50/90 mt-1">Aluno + plano + instituto/campus + simulado inicial, num fluxo só, com checklist antes de liberar</p>
        </Link>
        <p className="text-[11px] font-mono uppercase tracking-widest text-stone-400 mb-2">Acompanhamento</p>
        <div className="space-y-3 mb-5">
          <Link href="/analise-erros" className="block w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">🔎 Analisar prova</p>
            <p className="text-xs text-stone-500 mt-1">PDF/fotos da prova do aluno, erros e relatório</p>
          </Link>
          <Link href="/professor/redacoes" className="block w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">✍️ Redações recebidas</p>
            <p className="text-xs text-stone-500 mt-1">Fila, nota, comentário e histórico de feedback</p>
          </Link>
          <Link href="/professor/relatorios" className="block w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">🧭 Relatórios Yane</p>
            <p className="text-xs text-stone-500 mt-1">Aprovar ou recusar antes de aparecer para o aluno</p>
          </Link>
          <Link href="/" className="block w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">📚 Banco / PDF com gabarito</p>
            <p className="text-xs text-stone-500 mt-1">Filtrar questões e baixar PDF da equipe</p>
          </Link>
        </div>
        <p className="text-[11px] font-mono uppercase tracking-widest text-stone-400 mb-2">Questões</p>
        <p className="text-sm text-stone-600 mb-4">Como você quer adicionar questões?</p>
        <div className="space-y-3">
          <button onClick={() => { setModo('manual'); setErro(''); setSucesso(''); setForm({...CAMPOS_VAZIOS}); }} className="w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 hover:border-stone-300 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">✏️ Manual</p>
            <p className="text-xs text-stone-500 mt-1">Digita uma questão por vez com sugestão de IA</p>
          </button>
          <button onClick={() => { setModo('texto'); setErro(''); setSucesso(''); setTextoProva(''); setArquivosImagem([]); setArquivoPdf(null); }} className="w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 hover:border-stone-300 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">📄 PDF, foto ou texto da prova</p>
            <p className="text-xs text-stone-500 mt-1">Envia o PDF, uma foto ou cola o texto — a IA extrai e classifica todas as questões automaticamente</p>
          </button>
          <button onClick={() => { setModo('editar'); setErro(''); setSucesso(''); buscarQuestoesSalvas(); }} className="w-full text-left border border-stone-200 rounded-2xl p-4 hover:bg-stone-50 hover:border-stone-300 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">✏️ Editar questão salva</p>
            <p className="text-xs text-stone-500 mt-1">Corrigir ou atualizar questões já cadastradas</p>
          </button>
          <button onClick={() => { setModo('simulados'); setErro(''); setSucesso(''); }} className="w-full text-left border border-emerald-300 rounded-2xl p-4 hover:bg-emerald-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">🧭 Simulados por instituto</p>
            <p className="text-xs text-stone-500 mt-1">Publicar e liberar somente para alunos do instituto do simulado</p>
          </button>
          <button onClick={() => { setModo('acesso'); setErro(''); setSucesso(''); }} className="w-full text-left border border-emerald-300 rounded-2xl p-4 hover:bg-emerald-50 transition-colors duration-150">
            <p className="font-mono font-bold text-sm text-slate-900">🔐 Liberar acesso</p>
            <p className="text-xs text-stone-500 mt-1">Matrículas por plano, código de ativação e suspensão</p>
          </button>
        </div>
      </div>
    </Shell>
  );

  if (modo === 'simulados') return (
    <Shell>
      <div className="space-y-3">
        <button onClick={() => setModo('escolher')} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
        <SimuladosProfessora />
      </div>
    </Shell>
  );

  // Tela: liberar acesso por plano
  if (modo === 'acesso') return (
    <Shell>
      <div className="space-y-3">
        <button onClick={() => setModo('escolher')} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
        <PedidosUpgradeProfessora />
        <LiberarAcesso />
      </div>
    </Shell>
  );

  // Tela: manual
  if (modo === 'manual') {
    const letras = form.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
    return (
      <Shell>
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
          <div className="flex justify-between items-center mb-3">
            <button onClick={() => setModo('escolher')} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
            <span className="text-xs font-mono text-stone-500 uppercase">Nova questão</span>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Instituto" valor={form.instituto} onChange={e => atualizar('instituto', e.target.value)} placeholder="Ex: IFSP" />
              <Campo label="Ano" type="number" valor={form.ano} onChange={e => atualizar('ano', e.target.value)} placeholder="Ex: 2024" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Disciplina" valor={form.disciplina} onChange={e => atualizar('disciplina', e.target.value)} placeholder="Ex: Matemática" />
              <Campo label="Assunto" valor={form.assunto} onChange={e => atualizar('assunto', e.target.value)} placeholder="Ex: Frações" />
            </div>
            <Campo label="Enunciado" textarea valor={form.enunciado} onChange={e => atualizar('enunciado', e.target.value)} placeholder="Digite o enunciado" />

            <CampoImagens
              imagens={form.imagens}
              imagensPreview={form.imagensPreview}
              onAdicionar={file => {
                const atuais = form.imagens || [];
                if (atuais.length >= MAX_IMAGENS_POR_QUESTAO) return;
                atualizar('imagens', [...atuais, file]);
                atualizar('imagensPreview', [...(form.imagensPreview || []), URL.createObjectURL(file)]);
              }}
              onRemover={i => {
                atualizar('imagens', (form.imagens || []).filter((_, ix) => ix !== i));
                atualizar('imagensPreview', (form.imagensPreview || []).filter((_, ix) => ix !== i));
              }}
            />

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-mono uppercase tracking-wider text-stone-500">Alternativas</label>
                <div className="flex gap-2 text-xs">
                  <button onClick={() => atualizar('numOpcoes', 4)} className={`font-mono px-2 py-0.5 rounded border ${form.numOpcoes===4 ? 'bg-slate-900 text-white border-slate-900' : 'border-stone-300 text-stone-500'}`}>4</button>
                  <button onClick={() => atualizar('numOpcoes', 5)} className={`font-mono px-2 py-0.5 rounded border ${form.numOpcoes===5 ? 'bg-slate-900 text-white border-slate-900' : 'border-stone-300 text-stone-500'}`}>5</button>
                </div>
              </div>
              <div className="space-y-2">
                {letras.map(letra => (
                  <div key={letra} className="flex items-center gap-2">
                    <span className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-slate-900 font-mono font-bold text-sm flex-shrink-0">{letra}</span>
                    <input type="text" value={form[`opcao${letra}`]||''} onChange={e => atualizar(`opcao${letra}`, e.target.value)} placeholder={`Alternativa ${letra}`} className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600" />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Alternativa correta</label>
              <select value={form.correta} onChange={e => atualizar('correta', e.target.value)} className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600">
                {letras.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>

            <Campo label="Explicação (opcional)" textarea valor={form.explicacao} onChange={e => atualizar('explicacao', e.target.value)} placeholder="Deixe em branco para a IA gerar" />

            <div className="border border-stone-200 rounded-xl p-3 space-y-3 bg-stone-50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-stone-500">Classificação</span>
                <button onClick={() => classificarComIA('manual')} disabled={classificando==='manual'} className="text-xs font-mono bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-lg disabled:opacity-50">
                  {classificando==='manual' ? 'Analisando...' : '✦ Sugerir com IA'}
                </button>
              </div>
              {form.dicaIA && <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">💡 {form.dicaIA}</p>}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Padrão</label>
                  <input
                    list="padroes-lista-manual"
                    value={form.padrao || ''}
                    onChange={e => atualizar('padrao', e.target.value)}
                    placeholder="— não classificado —"
                    className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <datalist id="padroes-lista-manual">
                    {padroesDisponiveis.map(p => <option key={p} value={p} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Dificuldade</label>
                  <select value={form.dificuldade} onChange={e => atualizar('dificuldade', e.target.value)} className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600">
                    {DIFICULDADES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>
          {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4 text-xs text-red-700">{erro}</div>}
          {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mt-4 text-xs text-emerald-700">{sucesso}</div>}
          <button onClick={salvarManual} disabled={salvando} className="w-full mt-4 bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition">
            {salvando ? 'Salvando...' : 'Salvar questão ▸'}
          </button>
        </div>
      </Shell>
    );
  }

  // Tela: texto ou foto
  if (modo === 'texto') return (
    <Shell>
      <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
        <div className="flex justify-between items-center mb-3">
          <button onClick={() => setModo('escolher')} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
          <span className="text-xs font-mono text-stone-500 uppercase">Importar prova</span>
        </div>
        <p className="text-sm text-stone-600 mb-4">Envie o PDF da prova, uma foto/imagem, <span className="text-stone-400">ou</span> cole o texto.</p>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">PDF da prova</label>
            <input type="file" accept="application/pdf" onChange={e => { const f = e.target.files?.[0]||null; setArquivoPdf(f); if(f) { setTextoProva(''); setArquivosImagem([]); } }} className="w-full text-sm text-stone-600 border border-stone-300 rounded-lg p-2 bg-stone-50" />
            <p className="text-xs text-stone-400 mt-1">Limite de até 32MB (aprox. 100 páginas). Provas maiores: divida em partes.</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-stone-200" />
            <span className="text-xs text-stone-400 font-mono">ou</span>
            <div className="flex-1 h-px bg-stone-200" />
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Foto(s) ou imagem(ns) da prova</label>
            <input type="file" accept="image/*" multiple onChange={e => { const fs = Array.from(e.target.files || []); setArquivosImagem(fs); if(fs.length) { setTextoProva(''); setArquivoPdf(null); } }} className="w-full text-sm text-stone-600 border border-stone-300 rounded-lg p-2 bg-stone-50" />
            {arquivosImagem.length > 1 && <p className="text-xs text-emerald-700 mt-1 font-mono">{arquivosImagem.length} fotos selecionadas</p>}
          </div>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-stone-200" />
            <span className="text-xs text-stone-400 font-mono">ou</span>
            <div className="flex-1 h-px bg-stone-200" />
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Texto da prova</label>
            <textarea
              value={textoProva}
              onChange={e => { setTextoProva(e.target.value); if(e.target.value) { setArquivosImagem([]); setArquivoPdf(null); } }}
              placeholder="Cole aqui o texto completo da prova..."
              rows={8}
              className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Gabarito (opcional)</label>
            <input
              type="text"
              value={gabarito}
              onChange={e => setGabarito(e.target.value)}
              placeholder="Ex: ABCDABCDAB... (uma letra por questão)"
              className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <p className="text-xs text-stone-400 mt-1">Se não informar agora, poderá preencher na revisão.</p>
          </div>
        </div>

        {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4 text-xs text-red-700">{erro}</div>}

        <button onClick={extrairQuestoes} disabled={extraindo} className="w-full mt-4 bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition">
          {extraindo ? (etapaExtracao || 'Extraindo questões com IA...') : 'Extrair questões ▸'}
        </button>
      </div>
    </Shell>
  );

  // Tela: revisar lote
  if (modo === 'revisar') {
    const q = questoesLote[indiceRevisao];
    return (
      <Shell>
        <div className="space-y-3">
          <div className="bg-white border-2 border-slate-900 rounded-2xl p-4">
            <div className="flex justify-between items-center">
              <button onClick={() => { limparRascunho(); setModo('texto'); setQuestoesLote([]); }} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
              <span className="text-xs font-mono text-stone-500">{questoesLote.length} questões extraídas e classificadas</span>
            </div>
            <p className="text-xs text-emerald-700 mt-2">💾 Rascunho salvo automaticamente — pode fechar/atualizar a página sem perder as questões.</p>

            {gabarito && (
              <div className="mt-3">
                <button onClick={aplicarGabarito} className="text-xs bg-amber-100 text-amber-800 border border-amber-300 font-mono px-3 py-1 rounded-lg">
                  Aplicar gabarito às questões
                </button>
              </div>
            )}
          </div>

          {/* Navegação entre questões */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {questoesLote.map((_, i) => (
              <button key={i} onClick={() => setIndiceRevisao(i)} className={`flex-shrink-0 w-8 h-8 rounded-full text-xs font-mono font-bold border-2 transition ${i===indiceRevisao ? 'bg-slate-900 text-white border-slate-900' : 'border-stone-300 text-stone-600 bg-white'}`}>
                {i+1}
              </button>
            ))}
          </div>

          {q && (
            <FormQuestao
              q={q}
              idx={indiceRevisao}
              total={questoesLote.length}
              onChange={atualizarLote}
              onClassificar={classificarComIA}
              classificando={classificando}
              padroesDisponiveis={padroesDisponiveis}
              permitirImagem
            />
          )}

          {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">{erro}</div>}
          {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-700">{sucesso}</div>}

          <button onClick={salvarLote} disabled={salvandoLote} className="w-full bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition">
            {salvandoLote ? 'Salvando...' : `Salvar todas as ${questoesLote.length} questões ▸`}
          </button>
        </div>
      </Shell>
    );
  }

  // Tela: editar questões salvas
  // Tela: lista de pastas (uma por prova/instituto+ano)
  if (modo === 'editar' && !questaoEditando && !pastaSelecionada) return (
    <Shell>
      <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
        <div className="flex justify-between items-center mb-4">
          <button onClick={() => setModo('escolher')} className="text-xs text-stone-400 font-mono underline">◂ voltar</button>
          <span className="text-xs font-mono text-stone-500 uppercase">Editar questões</span>
        </div>
        {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mb-4 text-xs text-emerald-700">{sucesso}</div>}
        {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-xs text-red-700">{erro}</div>}

        <button
          onClick={reclassificarTodasSalvas}
          disabled={reclassificando}
          className="w-full mb-4 bg-amber-100 text-amber-800 border border-amber-300 font-mono uppercase tracking-wider text-xs font-bold py-2.5 rounded-lg disabled:opacity-50"
        >
          {reclassificando ? (progressoReclassificacao || 'Reclassificando...') : '🔄 Reclassificar todas automaticamente'}
        </button>

        {buscandoSalvas ? (
          <p className="text-sm text-stone-400">Carregando...</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs font-mono text-stone-400 mb-1">{questoesSalvas.length} questões no banco, em {pastasDeQuestoes().length} prova(s)</p>
            {pastasDeQuestoes().map(p => (
              <button
                key={`${p.instituto}|${p.ano}`}
                onClick={() => { setPastaSelecionada({ instituto: p.instituto, ano: p.ano }); limparSelecao(); }}
                className="w-full text-left border-2 border-slate-900 rounded-xl p-4 hover:bg-stone-50 transition flex items-center justify-between"
              >
                <div>
                  <p className="font-mono font-bold text-sm text-slate-900">{p.instituto} · {p.ano}</p>
                  <p className="text-xs text-stone-500 mt-1">{p.total} questõe{p.total === 1 ? '' : 's'}</p>
                </div>
                <span className="text-stone-400">▸</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Shell>
  );

  // Tela: conteúdo de uma pasta (todas as questões daquele instituto+ano)
  if (modo === 'editar' && !questaoEditando && pastaSelecionada) {
    const questoesDaPasta = questoesSalvas.filter(q => q.instituto === pastaSelecionada.instituto && q.ano === pastaSelecionada.ano);
    return (
      <Shell>
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
          <div className="flex justify-between items-center mb-4">
            <button onClick={() => { setPastaSelecionada(null); limparSelecao(); }} className="text-xs text-stone-400 font-mono underline">◂ pastas</button>
            <span className="text-xs font-mono text-stone-500 uppercase">{pastaSelecionada.instituto} · {pastaSelecionada.ano}</span>
          </div>
          {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mb-4 text-xs text-emerald-700">{sucesso}</div>}
          {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-xs text-red-700">{erro}</div>}

          {questoesDaPasta.length > 0 && (
            <div className="border border-stone-200 rounded-xl p-3 mb-4 bg-stone-50 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-mono text-stone-500">{selecionadas.length} selecionada(s) de {questoesDaPasta.length}</span>
                <div className="flex gap-3">
                  <button onClick={() => setSelecionadas(questoesDaPasta.map(q => q.id))} className="text-xs font-mono text-emerald-700 underline">selecionar todas</button>
                  <button onClick={limparSelecao} className="text-xs font-mono text-stone-400 underline">limpar</button>
                </div>
              </div>

              {selecionadas.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Novo ano</label>
                    <input
                      type="number"
                      value={novoAnoLote}
                      onChange={e => setNovoAnoLote(e.target.value)}
                      placeholder="— manter —"
                      className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Novo gabarito</label>
                    <select
                      value={novaCorretaLote}
                      onChange={e => setNovaCorretaLote(e.target.value)}
                      className="w-full border border-stone-300 rounded-lg p-2 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">— manter —</option>
                      {['A', 'B', 'C', 'D', 'E'].filter(l => questoesSalvas.filter(q => selecionadas.includes(q.id)).every(q => 'ABCDE'.indexOf(l) < (q.opcoes?.length || 0))).map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <button
                    onClick={aplicarEdicaoEmLote}
                    disabled={aplicandoLote}
                    className="col-span-2 bg-emerald-700 text-white font-mono uppercase tracking-wider text-xs font-bold py-2.5 rounded-lg disabled:bg-stone-300 transition"
                  >
                    {aplicandoLote ? 'Aplicando...' : `Aplicar às ${selecionadas.length} questão(ões) ▸`}
                  </button>
                  <p className="col-span-2 text-xs text-stone-400">
                    Deixe um campo em branco para não alterá-lo nas questões selecionadas.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {questoesDaPasta.map(q => (
              <div
                key={q.id}
                className={`w-full flex items-start gap-2 border rounded-xl p-3 transition ${selecionadas.includes(q.id) ? 'border-emerald-600 bg-emerald-50' : 'border-stone-200 hover:bg-stone-50'}`}
              >
                <input
                  type="checkbox"
                  checked={selecionadas.includes(q.id)}
                  onChange={() => alternarSelecao(q.id)}
                  className="mt-1 w-4 h-4 flex-shrink-0 accent-emerald-700"
                />
                <button onClick={() => {
                  const letras = (q.opcoes?.length === 5) ? ['A','B','C','D','E'] : ['A','B','C','D'];
                  const obj = { ...q, numOpcoes: q.opcoes?.length || 4 };
                  letras.forEach((l, i) => { obj[`opcao${l}`] = q.opcoes?.[i] || ''; });
                  setQuestaoEditando(obj);
                  setErro(''); setSucesso('');
                }} className="flex-1 text-left">
                  <p className="text-xs font-mono text-stone-400">{q.disciplina} · {q.assunto} · {q.anulada ? 'questão anulada' : `gabarito ${q.correta || '—'}`}</p>
                  <p className="text-sm text-slate-900 mt-1 line-clamp-2">{q.enunciado}</p>
                </button>
              </div>
            ))}
          </div>
        </div>
      </Shell>
    );
  }

  // Tela: editando questão específica
  if (modo === 'editar' && questaoEditando) return (
    <Shell>
      <div className="space-y-3">
        <div className="bg-white border-2 border-slate-900 rounded-2xl p-4 flex justify-between items-center">
          <button onClick={() => { setQuestaoEditando(null); }} className="text-xs text-stone-400 font-mono underline">◂ lista</button>
          <span className="text-xs font-mono text-stone-500 uppercase">Editando questão #{questaoEditando.id}</span>
        </div>

        <FormQuestao
          q={questaoEditando}
          idx={0}
          total={1}
          onChange={(_, campo, valor) => setQuestaoEditando(q => ({ ...q, [campo]: valor }))}
          onClassificar={async () => {
            setClassificando(0);
            try {
              const letras = questaoEditando.numOpcoes === 5 ? ['A','B','C','D','E'] : ['A','B','C','D'];
              const opcoes = letras.map(l => questaoEditando[`opcao${l}`]).filter(Boolean);
              const res = await apiFetch('/api/classificar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enunciado: questaoEditando.enunciado, opcoes, disciplina: questaoEditando.disciplina, assunto: questaoEditando.assunto }) });
              const data = await res.json();
              setQuestaoEditando(q => ({
                ...q,
                padrao: data.padrao || q.padrao,
                disciplina: q.disciplina?.trim() ? q.disciplina : (data.disciplina || q.disciplina),
                assunto: data.assunto || q.assunto,
                dificuldade: data.dificuldade || q.dificuldade,
                dicaIA: data.justificativa,
              }));
              if (data.padrao_novo && data.padrao && !padroesDisponiveis.includes(data.padrao)) {
                setPadroesDisponiveis(prev => [...prev, data.padrao].sort());
              }
            } catch(e) { setErro(e.message); }
            setClassificando(null);
          }}
          classificando={classificando}
          padroesDisponiveis={padroesDisponiveis}
        />

        {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">{erro}</div>}
        {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-700">{sucesso}</div>}

        <button onClick={salvarEdicao} disabled={salvando} className="w-full bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition">
          {salvando ? 'Salvando...' : 'Salvar alterações ▸'}
        </button>
      </div>
    </Shell>
  );

  return null;
}
