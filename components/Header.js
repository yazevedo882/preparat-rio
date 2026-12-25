'use client';

import Link from 'next/link';
import { useAuth } from '../app/AuthProvider';
import { supabase } from '../lib/supabaseClient';
import { ehEquipe, temRecurso } from '../lib/acesso';

export default function Header() {
  const { user, profile, acesso, loading } = useAuth();

  async function sair() {
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  const link = 'py-2 text-stone-500 hover:text-slate-900';

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 border-b border-stone-200 pb-2 mb-4 text-xs font-medium">
      <Link href="/" className="flex items-center gap-2 py-2 font-serif text-xl font-semibold text-slate-900">
        <span className="w-2 h-2 rounded-full bg-emerald-700" />
        Questões IF
      </Link>
      {!loading && (
        <div className="flex flex-wrap items-center gap-4">
          {user ? (
            <>
              {temRecurso(acesso, 'simulado', profile) && <Link href="/simulados" className={link}>Simulados</Link>}
              {!ehEquipe(acesso, profile) && acesso?.plano_codigo && acesso.plano_codigo !== 'completo' && (
                <Link href="/upgrade" className={link}>Upgrade</Link>
              )}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/analise-erros" className={link}>Analisar prova</Link>}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/desempenho" className={link}>Desempenho</Link>}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/relatorios" className={link}>Relatório Yane</Link>}
              {ehEquipe(acesso, profile) && <Link href="/professor" className={link}>Área do professor</Link>}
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
