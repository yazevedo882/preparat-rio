'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';

export default function Prova({ userId }) {
  const caminho = `${userId}/edital.pdf`;
  const [data, setData] = useState('');
  const [url, setUrl] = useState('');
  const [aviso, setAviso] = useState('');

  async function buscarEdital() {
    const { data: s } = await supabase.storage.from('editais').createSignedUrl(caminho, 3600);
    setUrl(s?.signedUrl || '');
  }
  useEffect(() => {
    buscarEdital();
    supabase.from('qif_estudos').select('prova_data').eq('user_id', userId).maybeSingle()
      .then(({ data: l }) => setData(l?.prova_data || ''));
  }, [userId]);

  async function salvarData(v) {
    setData(v);
    const { error } = await supabase.from('qif_estudos').upsert({ user_id: userId, prova_data: v || null });
    setAviso(error ? 'Não foi possível salvar a data.' : '');
  }
  async function enviar(arquivo) {
    if (!arquivo) return;
    setAviso('Enviando...');
    const { error } = await supabase.storage.from('editais').upload(caminho, arquivo, { upsert: true, contentType: 'application/pdf' });
    setAviso(error ? 'Não foi possível enviar o edital.' : '');
    if (!error) buscarEdital();
  }
  const faltam = data ? Math.ceil((new Date(`${data}T00:00`) - new Date()) / 864e5) : null;

  return (
    <section className="card space-y-3">
      <h2 className="font-serif text-2xl font-medium">Minha prova</h2>
      {faltam > 0 && <p><b className="text-3xl text-emerald-700">{faltam}</b> {faltam === 1 ? 'dia' : 'dias'} até a prova</p>}
      <label className="block text-sm">Data da prova
        <input type="date" value={data} onChange={(e) => salvarData(e.target.value)} className="block border border-stone-200 rounded-lg px-3 py-2" />
      </label>
      <label className="block text-sm">{url ? 'Trocar edital (PDF)' : 'Anexar edital (PDF)'}
        <input type="file" accept="application/pdf" onChange={(e) => enviar(e.target.files[0])} className="block w-full text-sm" />
      </label>
      {url && <a href={url} target="_blank" rel="noreferrer" className="block text-sm font-semibold text-emerald-700">Abrir meu edital →</a>}
      {aviso && <p role="status" className="text-sm text-stone-600">{aviso}</p>}
      <Link href="/desempenho" className="block text-sm font-semibold text-emerald-700">Ver meu desempenho e trilha →</Link>
    </section>
  );
}
