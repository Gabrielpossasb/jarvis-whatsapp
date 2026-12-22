// ─────────────────────────────────────────────
//  src/lib/api.js — cliente da API do JARVIS
// ─────────────────────────────────────────────
//
// Toda chamada ao backend passa por aqui. O header de autenticação é injetado
// num lugar só: antes disso, 9 das 14 chamadas não mandavam o token, e as
// rotas correspondentes ficaram abertas na internet.
//
// A autenticação é o access_token da sessão do Supabase, não mais um token
// estático (VITE_JARVIS_TOKEN). O token estático precisava estar no bundle
// servido ao navegador para o frontend poder mandá-lo — ou seja, era um
// "segredo" público, e qualquer um podia chamar /api/mensagem e gastar crédito
// da OpenAI. O access_token é por usuário, expira, e o SDK renova sozinho.
//
// A URL vem exclusivamente do ambiente. O fallback hardcoded que existia aqui
// publicava o endereço de produção no repositório — se VITE_JARVIS_URL não
// estiver configurada na Vercel, é melhor o app falhar do que apontar para um
// host fixo.

import { supabase } from "./supabase";

export const JARVIS_URL = import.meta.env.VITE_JARVIS_URL || "";

export async function api(path, options = {}) {
  // getSession renova o token se estiver vencido, então não precisamos tratar
  // expiração aqui.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  return fetch(`${JARVIS_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
}
