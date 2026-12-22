import { useState, useEffect } from "react";
import { AuthCtx } from "./AuthCtx";
import { supabase } from "../lib/supabase";

// `carregando` existe para não piscar a tela de login num refresh: o Supabase
// restaura a sessão do localStorage de forma assíncrona, então nos primeiros
// milissegundos a sessão é sempre null, mesmo com usuário logado.
export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      setCarregando(false);
    });

    // Cobre login, logout, refresh de token e expiração — inclusive feitos em
    // outra aba.
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      setSessao(novaSessao);
      setCarregando(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const valor = {
    sessao,
    usuario: sessao?.user ?? null,
    carregando,
    entrar: (email, senha) => supabase.auth.signInWithPassword({ email, password: senha }),
    sair: () => supabase.auth.signOut(),
  };

  return <AuthCtx.Provider value={valor}>{children}</AuthCtx.Provider>;
}
