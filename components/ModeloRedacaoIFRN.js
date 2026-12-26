'use client';

import { useState } from 'react';
import { CHECKLIST_REDACAO_IFRN, ESQUELETO_REDACAO_IFRN, pseudonimoDoTema } from '../lib/corretorRedacao';

// Modelo de cursinho (artigo de opinião): checklist + esqueleto preenchível.
// Só estrutura e padrões — nenhum texto de amostra/cursinho/aluno.
export default function ModeloRedacaoIFRN({ tema, onMontarTexto }) {
  const [aberto, setAberto] = useState(false);
  const [marcados, setMarcados] = useState({});
  const [campos, setCampos] = useState({});
  if (!/opini/i.test(tema?.genero || '')) return null;
  const pseudonimo = pseudonimoDoTema(tema);

  function montar() {
    const c = campos;
    const texto = [
      c.titulo,
      [c.repertorio, c.ponte, c.tese].filter(Boolean).join(' '),
      c.d1, c.d2, c.conclusao, pseudonimo,
    ].filter(Boolean).join('\n\n');
    if (onMontarTexto) onMontarTexto(texto);
  }

  return (
    <section className="bg-stone-50 border border-stone-200 rounded-xl p-4 text-sm space-y-3">
      <button onClick={() => setAberto(!aberto)} className="font-semibold text-slate-900">
        {aberto ? 'Ocultar' : 'Ver'} modelo de cursinho: título + 4 parágrafos + assinatura
      </button>
      {aberto && (
        <>
          <p className="text-stone-600">
            Introdução com repertório, ponte e tese com dois motivos; um argumento por
            desenvolvimento com conectivo e análise; conclusão retomando a tese.
            {pseudonimo ? ` Assine só: ${pseudonimo}.` : ''} Meta de treino: 25–30 linhas
            (teto de cursinho, não limite oficial; oficial é mais de 8 linhas autorais).
          </p>
          <div className="space-y-2">
            {ESQUELETO_REDACAO_IFRN.map(([id, rotulo]) => (
              <label key={id} className="block">
                <span className="text-xs text-stone-500">{rotulo}</span>
                <input
                  value={campos[id] || ''}
                  onChange={(e) => setCampos({ ...campos, [id]: e.target.value })}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm mt-1"
                />
              </label>
            ))}
            {onMontarTexto && (
              <button onClick={montar} className="border border-emerald-700 text-emerald-800 rounded-lg px-4 py-2 text-sm font-semibold">
                Montar rascunho no editor
              </button>
            )}
          </div>
          <div>
            <p className="font-semibold text-slate-900 mb-2">Checklist antes de enviar</p>
            {CHECKLIST_REDACAO_IFRN.map((item) => (
              <label key={item} className="flex gap-2 py-1 text-stone-700">
                <input type="checkbox" checked={Boolean(marcados[item])} onChange={(e) => setMarcados({ ...marcados, [item]: e.target.checked })} />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
