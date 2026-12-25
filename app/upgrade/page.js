'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Header from '../../components/Header';
import { useAuth } from '../AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { ehEquipe, nomePlano } from '../../lib/acesso';
import {
  PLANOS,
  diferencaUpgrade,
  formatarReais,
  modalidadeSugerida,
  planoPorCodigo,
} from '../../lib/planos';

const URL_PAGAMENTO = process.env.NEXT_PUBLIC_UPGRADE_PAGAMENTO_URL || '';
const URL_WHATSAPP = process.env.NEXT_PUBLIC_UPGRADE_WHATSAPP_URL || '';

function dataCurta(valor) {
  if (!valor) return '—';
  return new Date(valor).toLocaleDateString('pt-BR');
}

function rpcAusente(error) {
  return /solicitar_upgrade|meus_pedidos_upgrade|cancelar_meu_upgrade|function|schema cache/i
    .test(error?.message || '');
}

export default function Upgrade() {
  const { user, profile, acesso, loading, recarregarAcesso } = useAuth();
  const [modalidade, setModalidade] = useState('mensal');
  const [pedidos, setPedidos] = useState([]);
  const [carregandoPedidos, setCarregandoPedidos] = useState(true);
  const [enviando, setEnviando] = useState('');
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [migrationPendente, setMigrationPendente] = useState(false);

  const planoAtual = planoPorCodigo(acesso?.plano_codigo);
  const opcoes = useMemo(
    () => (planoAtual ? PLANOS.filter((plano) => plano.nivel > planoAtual.nivel) : []),
    [planoAtual],
  );
  const pendente = pedidos.find((pedido) => pedido.status === 'pendente');

  const carregarPedidos = useCallback(async () => {
    if (!user || ehEquipe(acesso, profile) || !acesso?.plano_codigo) {
      setCarregandoPedidos(false);
      return;
    }
    setCarregandoPedidos(true);
    const { data, error } = await supabase.rpc('meus_pedidos_upgrade');
    if (error) {
      if (rpcAusente(error)) setMigrationPendente(true);
      else setErro(error.message);
    } else {
      setPedidos(Array.isArray(data) ? data : []);
    }
    setCarregandoPedidos(false);
  }, [user, acesso, profile]);

  useEffect(() => {
    if (!loading && !user) window.location.href = '/login';
    if (!loading && user && ehEquipe(acesso, profile)) window.location.href = '/professor';
  }, [loading, user, acesso, profile]);

  useEffect(() => {
    if (acesso?.plano_codigo) setModalidade(modalidadeSugerida(acesso));
  }, [acesso?.plano_codigo, acesso?.inicio_em, acesso?.fim_em]);

  useEffect(() => { carregarPedidos(); }, [carregarPedidos]);

  async function pedirUpgrade(destino) {
    setEnviando(destino.codigo);
    setErro('');
    setSucesso('');
    const { data, error } = await supabase.rpc('solicitar_upgrade', {
      p_plano_destino: destino.codigo,
      p_modalidade: modalidade,
      p_observacoes: null,
    });
    if (error) {
      if (rpcAusente(error)) {
        setMigrationPendente(true);
        setErro('Upgrade ainda não foi ativado no banco. A migration 08 precisa ser aplicada e testada antes da liberação.');
      } else {
        setErro(error.message);
      }
    } else {
      const pedido = Array.isArray(data) ? data[0] : data;
      setSucesso(
        `Pedido de upgrade para ${destino.nome} registrado. ` +
        `Diferença ${modalidade === 'ciclo' ? 'do ciclo' : 'mensal'}: ${formatarReais(pedido?.diferenca_centavos)}. ` +
        'O plano só muda depois que a professora confirmar o pagamento da diferença.',
      );
      await carregarPedidos();
    }
    setEnviando('');
  }

  async function cancelarPendente() {
    if (!pendente) return;
    setEnviando('cancelar');
    setErro('');
    setSucesso('');
    const { error } = await supabase.rpc('cancelar_meu_upgrade', {
      p_pedido_id: pendente.pedido_id,
    });
    if (error) setErro(error.message);
    else {
      setSucesso('Pedido de upgrade cancelado. Seu plano atual continua igual.');
      await carregarPedidos();
    }
    setEnviando('');
  }

  async function verificarAcesso() {
    setEnviando('verificar');
    setErro('');
    const acessoAtual = await recarregarAcesso();
    if (acessoAtual?.plano_codigo && acessoAtual.plano_codigo !== acesso?.plano_codigo) {
      setSucesso(`Upgrade aplicado: seu plano agora é ${nomePlano(acessoAtual)}.`);
      await carregarPedidos();
    } else {
      setErro('Ainda não encontrei upgrade aplicado nesta conta. Confira se o pedido foi aprovado pela professora.');
    }
    setEnviando('');
  }

  if (loading) {
    return <main className="min-h-screen flex items-center justify-center p-4"><p className="text-sm text-stone-500">Carregando upgrade...</p></main>;
  }

  return (
    <main className="min-h-screen flex items-start justify-center p-4">
      <div className="w-full max-w-3xl">
        <Header />
        <h1 className="font-serif text-3xl font-medium text-[#162921] mb-2">Upgrade de plano</h1>
        <p className="text-sm text-stone-600 mb-5">
          Você pede o plano superior e paga só a diferença entre os preços. A data final da matrícula
          continua a mesma e suas respostas não são apagadas.
        </p>

        {erro && <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3 mb-4">{erro}</p>}
        {sucesso && <p className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-xl p-3 mb-4">{sucesso}</p>}
        {migrationPendente && (
          <p className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3 mb-4">
            A tela está pronta, mas o upgrade ainda não foi ativado no banco. A migration 08 precisa
            ser aplicada e testada antes de liberar pedidos reais.
          </p>
        )}

        {ehEquipe(acesso, profile) && (
          <section className="card text-sm space-y-2">
            <p>Conta da equipe não pede upgrade de aluno.</p>
            <Link href="/professor" className="underline text-emerald-700">Abrir pedidos na área da professora</Link>
          </section>
        )}

        {!ehEquipe(acesso, profile) && !planoAtual && (
          <section className="card text-sm space-y-2">
            <p>Sua conta ainda não tem plano ativo, então não há upgrade para pedir.</p>
            <Link href="/" className="underline text-emerald-700">Voltar para ativação do acesso</Link>
          </section>
        )}

        {!ehEquipe(acesso, profile) && planoAtual && (
          <div className="space-y-4">
            <section className="card">
              <p className="text-xs uppercase tracking-wider text-stone-500">Plano atual</p>
              <h2 className="font-serif text-2xl text-slate-900 mt-1">{planoAtual.nome}</h2>
              <p className="text-sm text-stone-600 mt-1">
                Válido até {dataCurta(acesso?.fim_em)} · {formatarReais(planoAtual.mensalCentavos)}/mês
                {' '}ou {formatarReais(planoAtual.cicloCentavos)} no ciclo
              </p>
              {opcoes.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4" aria-label="Modalidade da diferença">
                  {[
                    ['mensal', 'Diferença mensal'],
                    ['ciclo', 'Diferença do ciclo'],
                  ].map(([valor, rotulo]) => (
                    <button
                      key={valor}
                      onClick={() => setModalidade(valor)}
                      disabled={Boolean(pendente)}
                      className={`rounded-full px-4 py-2 text-sm border disabled:opacity-50 ${
                        modalidade === valor
                          ? 'bg-emerald-700 text-white border-emerald-700 font-semibold'
                          : 'border-stone-300 text-stone-600'
                      }`}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-stone-500 mt-3">
                A diferença é o preço do plano novo menos o preço do plano atual na modalidade escolhida.
                Ela não é proporcional aos dias restantes.
              </p>
            </section>

            {pendente && (
              <section className="card border-amber-300 bg-amber-50">
                <h2 className="font-semibold text-slate-900">Pedido pendente</h2>
                <p className="text-sm text-stone-700 mt-1">
                  {planoPorCodigo(pendente.plano_origem)?.nome || pendente.plano_origem}
                  {' → '}
                  {planoPorCodigo(pendente.plano_destino)?.nome || pendente.plano_destino}
                  {' · '}
                  {pendente.modalidade === 'ciclo' ? 'ciclo' : 'mensal'}
                  {' · diferença de '}
                  <strong>{formatarReais(pendente.diferenca_centavos)}</strong>
                </p>
                <p className="text-sm text-stone-600 mt-2">
                  Pague a diferença pelo link enviado pela professora. Checkout de plano cheio não confirma
                  upgrade automaticamente. Depois do pagamento, a professora aprova e o novo plano entra
                  na mesma matrícula.
                </p>
                <div className="flex flex-wrap gap-2 mt-4">
                  {URL_PAGAMENTO && (
                    <a href={URL_PAGAMENTO} target="_blank" rel="noreferrer" className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-semibold">
                      Pagar diferença
                    </a>
                  )}
                  {URL_WHATSAPP && (
                    <a href={URL_WHATSAPP} target="_blank" rel="noreferrer" className="border border-emerald-700 text-emerald-800 rounded-lg px-4 py-2 text-sm font-semibold">
                      Falar com a professora
                    </a>
                  )}
                  <button onClick={verificarAcesso} disabled={enviando === 'verificar'} className="border border-stone-300 rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                    {enviando === 'verificar' ? 'Verificando...' : 'Já paguei — verificar acesso'}
                  </button>
                  <button onClick={cancelarPendente} disabled={enviando === 'cancelar'} className="border border-red-300 text-red-700 rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                    {enviando === 'cancelar' ? 'Cancelando...' : 'Cancelar pedido'}
                  </button>
                </div>
                {!URL_PAGAMENTO && !URL_WHATSAPP && (
                  <p className="text-xs text-stone-500 mt-3">
                    Link de pagamento da diferença ainda não configurado no app. Aguarde a professora enviar
                    Pix/Hotmart da diferença; não pague o plano cheio achando que vira upgrade sozinho.
                  </p>
                )}
              </section>
            )}

            {opcoes.length === 0 && (
              <section className="card text-sm">Você já está no Completo, o plano mais alto. Não há upgrade disponível.</section>
            )}

            {opcoes.map((destino) => {
              const diferenca = diferencaUpgrade(planoAtual.codigo, destino.codigo, modalidade);
              return (
                <section key={destino.codigo} className="card">
                  <div className="flex flex-wrap justify-between gap-3">
                    <div>
                      <h2 className="font-serif text-2xl text-slate-900">{destino.nome}</h2>
                      <p className="text-sm text-stone-600 mt-1">
                        {formatarReais(destino.mensalCentavos)}/mês ou {formatarReais(destino.cicloCentavos)} no ciclo
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-wider text-stone-500">Diferença {modalidade === 'ciclo' ? 'do ciclo' : 'mensal'}</p>
                      <p className="font-serif text-2xl text-emerald-800">{formatarReais(diferenca)}</p>
                    </div>
                  </div>
                  <ul className="text-sm text-stone-700 list-disc pl-5 mt-3 space-y-1">
                    {destino.beneficios.map((beneficio) => <li key={beneficio}>{beneficio}</li>)}
                  </ul>
                  <button
                    onClick={() => pedirUpgrade(destino)}
                    disabled={Boolean(pendente) || carregandoPedidos || enviando === destino.codigo}
                    className="mt-4 w-full bg-emerald-700 text-white font-semibold py-3 rounded-lg disabled:bg-stone-300"
                  >
                    {enviando === destino.codigo
                      ? 'Registrando pedido...'
                      : pendente
                        ? 'Já existe pedido pendente'
                        : `Pedir upgrade para ${destino.nome}`}
                  </button>
                </section>
              );
            })}

            {pedidos.length > 0 && (
              <section className="card">
                <h2 className="font-mono font-bold text-xs uppercase tracking-wider text-stone-500 mb-3">Meus pedidos</h2>
                <div className="space-y-2 text-sm">
                  {pedidos.map((pedido) => (
                    <p key={pedido.pedido_id} className="border border-stone-200 rounded-lg p-3">
                      {planoPorCodigo(pedido.plano_origem)?.nome || pedido.plano_origem}
                      {' → '}
                      {planoPorCodigo(pedido.plano_destino)?.nome || pedido.plano_destino}
                      {' · '}
                      {formatarReais(pedido.diferenca_centavos)}
                      {' · '}
                      <strong>{pedido.status}</strong>
                      {' · '}
                      {dataCurta(pedido.criado_em)}
                      {pedido.observacoes_equipe ? ` · ${pedido.observacoes_equipe}` : ''}
                    </p>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
