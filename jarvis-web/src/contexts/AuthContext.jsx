import { useState, useEffect } from "react";
import { AuthCtx } from "./AuthCtx";
import { supabase, CHAVE_SESSAO } from "../lib/supabase";

// Login guardado no aparelho. O Supabase só o entrega depois de renovar o token
// pela internet, o que deixava o app parado no logo a cada abertura. Aqui ele
// vale só para já mostrar a tela: quem protege os dados é o servidor, e toda
// chamada espera o token renovado (lib/api.js e o próprio cliente do Supabase).
function sessaoGuardada() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE_SESSAO));
    return s?.refresh_token && s?.user ? s : null;
  } catch {
    return null;
  }
}

// `carregando` só acontece com um login guardado que não deu para ler.
export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(sessaoGuardada);
  const [carregando, setCarregando] = useState(!sessao);

  useEffect(() => {
    // Sem internet não dá para renovar o token e a sessão vem null, mas o login
    // continua guardado: esperar em vez de mandar a pessoa digitar a senha.
    const aplicar = s => {
      const guardada = s || sessaoGuardada();
      setSessao(guardada);
      setCarregando(!guardada && !!localStorage.getItem(CHAVE_SESSAO));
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
