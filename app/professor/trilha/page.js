'use client';

import Link from 'next/link';
import { useAuth } from '../../AuthProvider';
import LiberarTrilhaCompleta from '../../../components/LiberarTrilhaCompleta';

// Rota nova e aditiva: os fluxos antigos de /professor continuam intactos.
// Depois do teste no preview, o link desta rota entra no menu da professora.
export default function ProfessorTrilha() {
  const { user, profile, loading } = useAuth();

  return (
    <main className="min-h-screen bg-stone-100 flex items-start justify-center p-4">
      <div className="w-full max-w-lg space-y-3">
        <div className="text-center">
          <h1 className="font-mono text-2xl font-bold tracking-widest text-slate-900">
            QUESTÕES IF
          </h1>
          <p className="text-xs text-stone-500 mt-1">área do professor · trilha completa</p>
        </div>

        <Link href="/professor" className="text-xs text-stone-400 font-mono underline">
          ◂ voltar para a área do professor
        </Link>

        {loading && <p className="text-sm text-stone-500">Carregando...</p>}

        {!loading && !user && (
          <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
            <p className="text-sm text-stone-700 mb-4">
              Você precisa entrar com uma conta de professor aprovada.
            </p>
            <Link href="/login" className="text-sm font-semibold underline">
              Entrar
            </Link>
          </div>
        )}

        {!loading && user && !profile?.is_professor && (
          <div className="bg-white border-2 border-slate-900 rounded-2xl p-5">
            <p className="text-sm font-bold text-slate-900 mb-2">
              Área restrita a professores aprovados
            </p>
            <p className="text-sm text-stone-700">
              Esta conta não tem acesso de professor.
            </p>
          </div>
        )}

        {!loading && user && profile?.is_professor && <LiberarTrilhaCompleta />}
      </div>
    </main>
  );
}
