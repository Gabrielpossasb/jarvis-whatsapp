import { createClient } from "@supabase/supabase-js";

// Esta chave é pública por construção: tudo com prefixo VITE_ vai no bundle
// servido ao navegador. O que protege os dados não é ela ser secreta — é a RLS
// ligada na migração 011, que faz a chave anon sozinha não dar acesso a nada.
// Sem sessão autenticada, toda query volta vazia.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY;

export const CHAVE_SESSAO = "jarvis-auth";

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // A sessão sobrevive a fechar o app (é um PWA, usado todo dia no celular).
    storageKey: CHAVE_SESSAO,
  },
});
