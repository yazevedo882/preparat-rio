'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../app/AuthProvider';
import { supabase } from '../lib/supabaseClient';
import { ehEquipe, temRecurso } from '../lib/acesso';

export default function Header() {
  const { user, profile, acesso, loading } = useAuth();
  const pathname = usePathname();

  async function sair() {
    await supabase.auth.signOut();
    window.location.href = '/';
  }

  const link = (href) =>
    `px-3 py-1.5 rounded-full transition-colors duration-150 ${
      pathname === href || (href !== '/' && pathname?.startsWith(`${href}/`))
        ? 'bg-emerald-50 text-slate-900 font-semibold'
        : 'text-stone-500 hover:text-slate-900 hover:bg-stone-100'
    }`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-stone-200 pb-3 mb-6 text-xs font-medium">
      <Link href="/" className="flex items-center gap-2 py-1 font-serif text-xl font-semibold text-slate-900">
        <span className="w-2 h-2 rounded-full bg-emerald-700" />
        Questões IF
      </Link>
      {!loading && (
        <nav className="flex flex-wrap items-center gap-1" aria-label="Navegação principal">
          {user ? (
            <>
              {temRecurso(acesso, 'simulado', profile) && <Link href="/simulados" className={link('/simulados')}>Simulados</Link>}
              {temRecurso(acesso, 'simulado', profile) && (ehEquipe(acesso, profile) || (profile?.instituto_alvo || '').toUpperCase() === 'IFRN') && <Link href="/redacao" className={link('/redacao')}>Redação</Link>}
              {!ehEquipe(acesso, profile) && acesso?.plano_codigo && acesso.plano_codigo !== 'completo' && (
                <Link href="/upgrade" className={link('/upgrade')}>Upgrade</Link>
              )}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/analise-erros" className={link('/analise-erros')}>Analisar prova</Link>}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/desempenho" className={link('/desempenho')}>Desempenho</Link>}
              {temRecurso(acesso, 'relatorio', profile) && <Link href="/relatorios" className={link('/relatorios')}>Relatório Yane</Link>}
              {ehEquipe(acesso, profile) && <Link href="/professor" className={link('/professor')}>Área do professor</Link>}
              {ehEquipe(acesso, profile) && (
                <Link href="/professor/trilha" className={`${link('/professor/trilha')} border border-emerald-300 font-semibold text-emerald-700`}>
                  Liberar trilha
                </Link>
              )}
              <button onClick={sair} className="px-3 py-1.5 rounded-full text-stone-500 hover:text-slate-900 hover:bg-stone-100 transition-colors duration-150">Sair</button>
            </>
          ) : (
            <>
              <Link href="/login" className={link('/login')}>Entrar</Link>
              <Link href="/cadastro-conta" className={link('/cadastro-conta')}>Criar conta</Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
