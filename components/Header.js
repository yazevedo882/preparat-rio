'use client';

import Link from 'next/link';
import { useAuth } from '../app/AuthProvider';
import { supabase } from '../lib/supabaseClient';

export default function Header() {
  const { user, profile, loading } = useAuth();

  async function sair() {
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  const link = 'py-2 text-stone-500 hover:text-slate-900';

  return (
    <header className="if-header flex flex-wrap items-center justify-between gap-x-4 border-b border-stone-200 pb-2 mb-4 text-xs font-medium">
      <Link href="/" className="flex items-center gap-2 py-2 font-serif text-xl font-semibold text-slate-900">
        <span className="if-brand-mark" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6.5C9 4.5 5.5 4.5 3 5.5v12c3-1 6.5-1 9 1 2.5-2 6-2 9-1v-12c-2.5-1-6-1-9 1Z"/><path d="M12 6.5v12"/></svg></span>
        Questões IF
      </Link>
      {!loading && (
        <div className="flex flex-wrap items-center gap-4">
          {user ? (
            <>
              <Link href="/analise-erros" className={link}>Analisar prova</Link>
              {profile?.is_professor && <Link href="/professor" className={link}>Área do professor</Link>}
              <button onClick={sair} className={link}>Sair</button>
            </>
          ) : (
            <>
              <Link href="/login" className={link}>Entrar</Link>
              <Link href="/cadastro-conta" className={link}>Criar conta</Link>
            </>
          )}
        </div>
      )}
    </header>
  );
}
