import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border-2 border-slate-900 rounded-2xl p-6 text-center">
        <p className="text-xs font-mono uppercase tracking-wider text-stone-400 mb-2">Página não encontrada</p>
        <h1 className="text-xl font-bold text-slate-900 mb-2">Esse caminho não existe por aqui</h1>
        <p className="text-sm text-stone-600 mb-5">
          O link pode estar incompleto ou a página pode ter mudado de lugar.
        </p>
        <Link
          href="/"
          className="block w-full bg-emerald-700 text-white font-mono uppercase tracking-wider text-sm font-bold py-3 rounded-lg"
        >
          Voltar para as questões ▸
        </Link>
        <Link href="/login" className="block text-xs underline text-stone-500 mt-4">
          Ir para o login
        </Link>
      </div>
    </main>
  );
}
