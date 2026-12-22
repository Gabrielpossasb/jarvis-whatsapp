// ─────────────────────────────────────────────
//  services/supabase.js — Clientes Supabase
// ─────────────────────────────────────────────
//
// Dois clientes, com papéis diferentes:
//
//   supabase      — service_role, ignora RLS. É o client de trabalho: webhook,
//                   cron jobs e rotas /api. Esses caminhos não têm usuário
//                   logado (a Evolution API não faz login, o cron roda sozinho),
//                   então precisam passar por cima da RLS ligada na migração 011.
//
//   supabaseAuth  — chave anon, usada SÓ para validar o token de quem chama
//                   /api (ver autenticarWeb em index.js). Não lê dado de
//                   negócio; com RLS ligada ela não conseguiria mesmo.

const { createClient } = require("@supabase/supabase-js");
const { CONFIG } = require("../config");

// Sem a service_role e com RLS ligada, toda query volta vazia sem erro —
// falha silenciosa, o pior tipo. Avisa alto no boot em vez de deixar o bot
// "funcionando" e gravando nada.
if (!CONFIG.SUPABASE_SERVICE_KEY) {
  console.error(
    "⚠️  SUPABASE_SERVICE_KEY não configurada. Com a RLS da migração 011 ativa,\n" +
    "    o backend não vai conseguir ler nem gravar nada. Configure a chave\n" +
    "    service_role (Supabase → Project Settings → API) no Render."
  );
}

const supabase = createClient(
  CONFIG.SUPABASE_URL,
  CONFIG.SUPABASE_SERVICE_KEY || CONFIG.SUPABASE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const supabaseAuth = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

module.exports = { supabase, supabaseAuth };
