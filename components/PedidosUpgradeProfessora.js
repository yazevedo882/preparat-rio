'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { formatarReais, planoPorCodigo } from '../lib/planos';

function dataCurta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('pt-BR');
}

function nomePlano(codigo) {
  return planoPorCodigo(codigo)?.nome || codigo || '—';
}

export default function PedidosUpgradeProfessora() {
  const [pedidos, setPedidos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [decidindo, setDecidindo] = useState('');
  const [confirmando, setConfirmando] = useState(null);
  const [metodo, setMetodo] = useState('Pix/Hotmart da diferença');
  const [referencia, setReferencia] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [emailCopiado, setEmailCopiado] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    const { data, error } = await supabase.rpc('pedidos_upgrade_equipe');
    if (error) {
      if (/pedidos_upgrade_equipe|function|schema cache/i.test(error.message || '')) {
        setMigrationPendente(true);
      } else {
        setErro(error.message);
      }
    } else {
      setPedidos(Array.isArray(data) ? data : []);
    }
    setCarregando(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  async function copiarEmail(email) {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const campo = document.createElement('textarea');
      campo.value = email;
      document.body.appendChild(campo);
      campo.select();
      document.execCommand('copy');
      campo.remove();
    }
    setEmailCopiado(email);
    window.setTimeout(() => setEmailCopiado(''), 2500);
  }

  async function decidir(pedido, decisao) {
    setDecidindo(`${pedido.pedido_id}:${decisao}`);
    setErro('');
    setSucesso('');
    const { data, error } = await supabase.rpc('decidir_upgrade', {
      p_pedido_id: pedido.pedido_id,
      p_decisao: decisao,
      p_pagamento_metodo: metodo.trim() || null,
      p_pagamento_referencia: referencia.trim() || null,
      p_observacoes: observacoes.trim() || null,
    });
    if (error) {
      setErro(`Não foi possível ${decisao} o upgrade: ${error.message}`);
    } else {
      const resultado = Array.isArray(data) ? data[0] : data;
      setSucesso(
        decisao === 'aprovar'
          ? `Upgrade aprovado para ${pedido.nome || pedido.email}: plano ${nomePlano(resultado?.plano_destino)} ` +
            `na mesma matrícula, válido até ${dataCurta(resultado?.fim_em)}. O aluno verifica o acesso e entra sem código.`
          : `Pedido de upgrade recusado para ${pedido.nome || pedido.email}. O plano atual não mudou.`,
      );
      setConfirmando(null);
      setReferencia('');
      setObservacoes('');
      await carregar();
    }
    setDecidindo('');
  }

  const pendentes = pedidos.filter((pedido) => pedido.status === 'pendente');
  const historico = pedidos.filter((pedido) => pedido.status !== 'pendente');

  return (
    <div className="bg-white border-2 border-slate-900 rounded-2xl p-5 space-y-4">
      <div>
        <h2 className="font-mono font-bold text-sm text-slate-900">Pedidos de upgrade</h2>
        <p className="text-xs text-stone-500 mt-1">
          Aluno pede e paga a diferença fora do app. Só aprove depois de confirmar o pagamento;
          a aprovação muda o plano na mesma matrícula e preserva a data final.
        </p>
      </div>

      {migrationPendente && (
        <p className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
          Upgrade ainda não foi ativado no banco. A migration 08 precisa ser aplicada e testada
          antes de pedidos reais aparecerem aqui.
        </p>
      )}
      {erro && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700">{erro}</div>}
      {sucesso && <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-700">{sucesso}</div>}
      {carregando && <p className="text-sm text-stone-500">Carregando pedidos...</p>}
      {!carregando && !migrationPendente && pendentes.length === 0 && (
        <p className="text-sm text-stone-500">Nenhum pedido de upgrade pendente.</p>
      )}

      <div className="space-y-3">
        {pendentes.map((pedido) => {
          const confirmandoEste = confirmando === pedido.pedido_id;
          return (
            <div key={pedido.pedido_id} className="border border-amber-300 bg-amber-50 rounded-xl p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="text-slate-900">{pedido.nome || 'Aluno sem nome'}</strong>
                <span className="text-xs font-mono uppercase">
                  {nomePlano(pedido.plano_origem)} → {nomePlano(pedido.plano_destino)} · pendente
                </span>
              </div>
              {pedido.email && (
                <p className="text-xs text-slate-700 mt-1 break-all">
                  E-mail cadastrado: <span className="font-mono">{pedido.email}</span>
                </p>
              )}
              <p className="text-xs text-stone-600 mt-1">
                {pedido.modalidade === 'ciclo' ? 'Diferença do ciclo' : 'Diferença mensal'}:{' '}
                <strong>{formatarReais(pedido.diferenca_centavos)}</strong>
                {' · matrícula até '}{dataCurta(pedido.fim_em)}
                {pedido.instituto_alvo ? ` · instituto-alvo: ${pedido.instituto_alvo}` : ''}
                {' · pedido em '}{dataCurta(pedido.criado_em)}
              </p>
              {pedido.observacoes_aluno && (
                <p className="text-xs text-stone-600 mt-1">Aluno: {pedido.observacoes_aluno}</p>
              )}
              <div className="flex flex-wrap gap-2 mt-3">
                {pedido.email && (
                  <>
                    <button onClick={() => copiarEmail(pedido.email)} className="text-xs border border-stone-300 bg-white rounded-lg px-2.5 py-1.5">
                      {emailCopiado === pedido.email ? 'E-mail copiado' : 'Copiar e-mail'}
                    </button>
                    <a href={`mailto:${pedido.email}`} className="text-xs border border-stone-300 bg-white rounded-lg px-2.5 py-1.5">
                      Enviar e-mail
                    </a>
                  </>
                )}
                {!confirmandoEste && (
                  <button
                    onClick={() => setConfirmando(pedido.pedido_id)}
                    className="text-xs bg-emerald-700 text-white rounded-lg px-3 py-1.5 font-semibold"
                  >
                    Confirmar pagamento e decidir
                  </button>
                )}
              </div>

              {confirmandoEste && (
                <div className="mt-3 bg-white border border-stone-200 rounded-lg p-3 space-y-2">
                  <p className="text-xs text-stone-700">
                    Aprovar só se a diferença de <strong>{formatarReais(pedido.diferenca_centavos)}</strong>{' '}
                    já caiu. Checkout de plano cheio não confirma upgrade automaticamente.
                  </p>
                  <input
                    value={metodo}
                    onChange={(e) => setMetodo(e.target.value)}
                    placeholder="Método do pagamento da diferença"
                    className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm"
                  />
                  <input
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                    placeholder="Referência/transação (opcional)"
                    className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm"
                  />
                  <input
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Observação para o aluno (opcional)"
                    className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => decidir(pedido, 'aprovar')}
                      disabled={Boolean(decidindo)}
                      className="bg-emerald-700 text-white rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      {decidindo === `${pedido.pedido_id}:aprovar` ? 'Aprovando...' : 'Pagamento confirmado — aprovar upgrade'}
                    </button>
                    <button
                      onClick={() => decidir(pedido, 'recusar')}
                      disabled={Boolean(decidindo)}
                      className="border border-red-300 text-red-700 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
                    >
                      {decidindo === `${pedido.pedido_id}:recusar` ? 'Recusando...' : 'Recusar pedido'}
                    </button>
                    <button
                      onClick={() => setConfirmando(null)}
                      disabled={Boolean(decidindo)}
                      className="border border-stone-300 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
                    >
                      Voltar
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {historico.length > 0 && (
        <div className="border-t border-stone-200 pt-3">
          <h3 className="font-mono font-bold text-xs uppercase tracking-wider text-stone-500 mb-2">Histórico recente</h3>
          <div className="space-y-2 text-xs text-stone-600">
            {historico.slice(0, 10).map((pedido) => (
              <p key={pedido.pedido_id} className="border border-stone-200 rounded-lg p-2.5">
                {pedido.nome || pedido.email || 'Aluno'} · {nomePlano(pedido.plano_origem)} →{' '}
                {nomePlano(pedido.plano_destino)} · {formatarReais(pedido.diferenca_centavos)} ·{' '}
                <strong>{pedido.status}</strong> · {dataCurta(pedido.decidido_em || pedido.criado_em)}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
