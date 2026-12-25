'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';

export default function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const router = useRouter();

  async function entrar(evento) {
    evento.preventDefault();
    setErro('');
    setAviso('');
    if (!email.trim() || !senha) {
      setErro('Preencha e-mail e senha.');
      return;
    }
    setCarregando(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    setCarregando(false);
    if (error) {
      setErro('E-mail ou senha incorretos. Confira os dados ou use “Esqueci minha senha”.');
      return;
    }
    // Papel decide a casa: professora cai na área do professor, aluno no treino.
    const { data: perfil } = await supabase
      .from('profiles').select('is_professor, role').eq('id', data.user.id).maybeSingle();
    const equipe = perfil?.is_professor === true || perfil?.role === 'professor' || perfil?.role === 'admin';
    router.push(equipe ? '/professor' : '/');
  }

  async function recuperarSenha() {
    setErro('');
    setAviso('');
    if (!email.trim()) {
      setErro('Digite seu e-mail acima para receber o link de recuperação.');
      return;
    }
    setEnviandoRecuperacao(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    setEnviandoRecuperacao(false);
    if (error) {
      setErro('Não foi possível enviar o link agora. Confira o e-mail e tente novamente.');
      return;
    }
    setAviso('Se houver uma conta com esse e-mail, enviamos um link para você criar uma nova senha. Confira também a caixa de spam.');
  }

  return (
    <div className="min-h-screen bg-stone-100 flex items-start justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-4">
          <h1 className="font-mono text-2xl font-bold tracking-widest text-slate-900">QUESTÕES IF</h1>
          <p className="text-xs text-stone-500 mt-1">entrar na sua conta</p>
        </div>

        <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
          <form onSubmit={entrar}>
            <div className="space-y-3">
              <div>
                <label htmlFor="email" className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">E-mail</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <div>
                <label htmlFor="senha" className="block text-xs font-mono uppercase tracking-wider text-stone-500 mb-1">Senha</label>
                <div className="flex gap-2">
                  <input
                    id="senha"
                    type={mostrarSenha ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="••••••••"
                    className="flex-1 border border-stone-300 rounded-lg p-2.5 bg-stone-50 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((valor) => !valor)}
                    className="border border-stone-300 rounded-lg px-3 text-xs text-stone-600 bg-white"
                    aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {mostrarSenha ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>
            </div>

            {erro && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4 text-xs text-red-700">{erro}</div>
            )}
            {aviso && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mt-4 text-xs text-emerald-800">{aviso}</div>
            )}

            <button
              type="submit"
              disabled={carregando}
              className="w-full mt-4 bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg disabled:bg-stone-300 transition"
            >
              {carregando ? 'Entrando...' : 'Entrar ▸'}
            </button>
          </form>

          <button
            type="button"
            onClick={recuperarSenha}
            disabled={enviandoRecuperacao}
            className="w-full text-xs underline text-stone-600 mt-4 disabled:opacity-50"
          >
            {enviandoRecuperacao ? 'Enviando link...' : 'Esqueci minha senha'}
          </button>

          <p className="text-xs text-stone-500 mt-4 text-center">
            Ainda não tem conta?{' '}
            <Link href="/cadastro-conta" className="underline text-slate-900 font-bold">
              Criar conta
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
