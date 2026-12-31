'use client';
// Patch sobre components/RelatorioYane.js (main c44f6cb): familia primeiro,
// BNCC so alta em linguagem simples; compativel com conteudo antigo.
export default function RelatorioYane({ conteudo }) {
  if (!conteudo) return null;
  return <div className="space-y-4 text-sm">
    <p className="text-stone-600">{conteudo.transparencia}</p>
    <p><strong>Nota:</strong> {conteudo.nota?.acertos}/{conteudo.nota?.total}</p>
    <div><h3 className="font-semibold mb-2">3 maiores vazamentos</h3>
      {(conteudo.vazamentos || []).map((v, i) => <article key={i} className="border rounded-xl p-3 mb-2">
        <strong>{v.disciplina} — {v.assunto}: {v.erros}/{v.total} erros</strong>
        {v.fonte === 'familia' && v.passo_decisivo && <p>Passo decisivo: {v.passo_decisivo}</p>}
        {v.o_que_prova_cobra && <p>{v.o_que_prova_cobra}</p>}
        {v.bncc_codigo_alta
          ? <p className="text-xs text-stone-500">BNCC (alta confiança): {v.bncc_linguagem_simples || v.assunto} · {v.bncc_codigo_alta}</p>
          : v.bncc_codigos && <p className="text-xs text-stone-500">BNCC referência: {Array.isArray(v.bncc_codigos) ? v.bncc_codigos.join(', ') : v.bncc_codigos}</p>}
        <p>{v.acao}</p>
      </article>)}
    </div>
    <div><h3 className="font-semibold">Cronograma 70/30</h3><p>{conteudo.cronograma?.trilha_70}</p><p>{conteudo.cronograma?.correcao_30}</p><p>{conteudo.cronograma?.entrega}</p></div>
    {Object.keys(conteudo.reteste || {}).length > 0 && <div><h3 className="font-semibold">Reteste</h3><pre className="whitespace-pre-wrap">{JSON.stringify(conteudo.reteste, null, 2)}</pre></div>}
  </div>;
}
