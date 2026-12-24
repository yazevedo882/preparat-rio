'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { carregarAcesso } from '../lib/acesso';

const AuthContext = createContext({
  user: null,
  profile: null,
  acesso: null,
  loading: true,
  recarregarPerfil: () => {},
  recarregarAcesso: async () => null,
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [acesso, setAcesso] = useState(null);
  const [loading, setLoading] = useState(true);

  const carregarTudo = useCallback(async (usuario) => {
    if (!usuario) {
      setProfile(null);
      setAcesso(null);
      return null;
    }
    const [{ data: perfil }, acessoAtual] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', usuario.id).maybeSingle(),
      carregarAcesso(supabase).catch(() => null),
    ]);
    setProfile(perfil || null);
    setAcesso(acessoAtual);
    return acessoAtual;
  }, []);

  useEffect(() => {
    let ativo = true;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!ativo) return;
      setUser(session?.user || null);
      await carregarTudo(session?.user || null);
      if (ativo) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      carregarTudo(session?.user || null);
    });

    return () => {
      ativo = false;
      listener.subscription.unsubscribe();
    };
  }, [carregarTudo]);

  const recarregarPerfil = useCallback(() => {
    if (user) carregarTudo(user);
  }, [user, carregarTudo]);

  const recarregarAcesso = useCallback(async () => {
    if (!user) return null;
    return carregarTudo(user);
  }, [user, carregarTudo]);

  return (
    <AuthContext.Provider value={{ user, profile, acesso, loading, recarregarPerfil, recarregarAcesso }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
