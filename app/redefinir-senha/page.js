'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';

export default function RedefinirSenha() {
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const router = useRouter();

  async function salvar(evento) {
    evento.preventDefault();
    setErro('');

    if (senha.length < 6) {
      setErro('A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (senha !== confirmacao) {
      setErro('As senhas digitadas não são iguais.');
      return;
    }

    setCarregando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setCarregando(false);

    if (error) {
      setErro('Não foi possível redefinir a senha. O link pode ter expirado. Volte ao login e peça um novo link.');
      return;
    }

    setSucesso(true);
    setTimeout(() => router.push('/'), 1200);
  }

  return (
    <div className="min-h-screen bg-stone-100 flex items-start justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-4">
          <h1 className="font-mono text-2xl font-bold tracking-widest text-slate-900">QUESTÕES IF</h1>
          <p className="text-xs text-stone-500 mt-1">criar uma nova senha</p>
        </div>

        <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
          {sucesso ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-sm text-emerald-800">
              Senha atualizada. Entrando na sua conta...
            </div>
          ) : (
            <form onSubmit={salvar}>
              <div className="space-y-3">
                <div>
                  <label htmlFor="nova-senha" className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">
                    Nova senha
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="nova-senha"
                      type={mostrarSenha ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      placeholder="mínimo 6 caracteres"
                      className="flex-1 border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarSenha((valor) => !valor)}
                      className="border border-stone-300 rounded-lg px-3 text-xs text-stone-600 bg-white"
                    >
                      {mostrarSenha ? 'Ocultar' : 'Mostrar'}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="confirmar-senha" className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">
                    Confirmar nova senha
                  </label>
                  <input
                    id="confirmar-senha"
                    type={mostrarSenha ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmacao}
                    onChange={(e) => setConfirmacao(e.target.value)}
                    placeholder="digite novamente"
                    className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
              </div>

              {erro && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4 text-xs text-red-700">{erro}</div>
              )}

              <button
                type="submit"
                disabled={carregando}
                className="w-full mt-4 bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition"
              >
                {carregando ? 'Salvando...' : 'Salvar nova senha ▸'}
              </button>
            </form>
          )}

          <p className="text-xs text-stone-500 mt-4 text-center">
            <Link href="/login" className="underline text-slate-900">Voltar para o login</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
