import { useState, useEffect } from "react";
import { AuthCtx } from "./AuthCtx";
import { supabase, CHAVE_SESSAO } from "../lib/supabase";

// `carregando` existe para não piscar a tela de login num refresh: o Supabase
// restaura a sessão do localStorage de forma assíncrona, então nos primeiros
// milissegundos a sessão é sempre null, mesmo com usuário logado.
export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    // Sem internet não dá para renovar o token e a sessão vem null, mas o login
    // continua guardado: esperar em vez de mandar a pessoa digitar a senha.
    const aplicar = s => {
      setSessao(s);
      setCarregando(!s && !!localStorage.getItem(CHAVE_SESSAO));
      // Pede ao navegador para não apagar o login quando faltar espaço.
      if (s) navigator.storage?.persist?.().catch(() => {});
    };

    supabase.auth.getSession().then(({ data }) => aplicar(data.session));

    // Cobre login, logout, refresh de token e expiração — inclusive feitos em
    // outra aba.
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      aplicar(novaSessao);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const valor = {
    sessao,
    usuario: sessao?.user ?? null,
    carregando,
    entrar: (email, senha) => supabase.auth.signInWithPassword({ email, password: senha }),
    // "local": o padrão do Supabase é "global", que desconecta todos os aparelhos.
    sair: async () => {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (!error) return;
      // Sem internet o Supabase mantém a sessão; sair tem que funcionar assim mesmo.
      localStorage.removeItem(CHAVE_SESSAO);
      setSessao(null);
      setCarregando(false);
    },
  };

  return <AuthCtx.Provider value={valor}>{children}</AuthCtx.Provider>;
}
