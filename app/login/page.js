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

  const campo = 'flex items-center gap-3 rounded-2xl border border-stone-300 bg-white/70 px-4 focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/30';
  const entrada = 'min-w-0 flex-1 bg-transparent py-3.5 text-base text-slate-900 focus:outline-none';
  const link = 'font-medium text-emerald-800 underline underline-offset-4';

  return (
    <main className="min-h-screen bg-[#FBF8F0] lg:grid lg:grid-cols-[55%_45%]">
      {/* Painel da marca: a foto em /public/login-painel.jpg cobre o nome; sem ela, ficam o degradê e o nome. */}
      <div className="relative flex h-40 items-center justify-center overflow-hidden bg-gradient-to-br from-[#062816] via-[#021409] to-[#0d3a20] lg:h-auto">
        <p className="text-3xl text-white lg:text-5xl">
          Preparatório<span className="font-semibold text-lime-400">IF</span>
        </p>
        <div aria-hidden="true" className="absolute inset-0 hidden bg-cover bg-left lg:block" style={{ backgroundImage: "url('/login-painel.jpg')" }} />
      </div>

      <div className="flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          <h1 className="font-serif text-5xl font-semibold text-[#062816] lg:text-7xl">Entrar</h1>
          <p className="mt-2 text-lg text-stone-500">Acesse sua conta.</p>

          <form onSubmit={entrar} noValidate className="mt-8">
            <label htmlFor="email" className="mb-2 block text-sm font-semibold text-[#062816]">E-mail</label>
            <div className={campo}>
              <Icone d="M3 6h18v12H3zM3 7l9 7 9-7" />
              <input id="email" type="email" autoComplete="email" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="seu@email.com" className={entrada} />
            </div>

            <label htmlFor="senha" className="mb-2 mt-5 block text-sm font-semibold text-[#062816]">Senha</label>
            <div className={campo}>
              <Icone d="M6 10h12v10H6zM8.5 10V7a3.5 3.5 0 0 1 7 0v3" />
              <input id="senha" type={mostrarSenha ? 'text' : 'password'} autoComplete="current-password" value={senha}
                onChange={(e) => setSenha(e.target.value)} placeholder="••••••••" className={entrada} />
              <button type="button" onClick={() => setMostrarSenha((valor) => !valor)} className="p-1"
                aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}>
                <Icone d={`M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z${mostrarSenha ? '' : 'M4 20L20 4'}`} />
              </button>
            </div>

            <div className="mt-3 text-right">
              <button type="button" onClick={recuperarSenha} disabled={enviandoRecuperacao} className={`text-sm disabled:opacity-50 ${link}`}>
                {enviandoRecuperacao ? 'Enviando link...' : 'Esqueci minha senha'}
              </button>
            </div>

            {erro && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{erro}</p>}
            {aviso && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}

            <button type="submit" disabled={carregando}
              className="mt-5 w-full rounded-full bg-[#062816] py-4 text-lg font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60">
              {carregando ? 'Entrando...' : 'Continuar →'}
            </button>
          </form>

          <div className="my-7 flex items-center gap-4 text-sm text-stone-500">
            <span className="h-px flex-1 bg-stone-300" />ou<span className="h-px flex-1 bg-stone-300" />
          </div>
          <p className="text-center text-sm text-stone-500">
            Não tem conta? <Link href="/cadastro-conta" className={link}>Criar conta</Link>
          </p>
        </div>
      </div>
    </main>
  );
}

function Icone({ d }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-[#062816]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
