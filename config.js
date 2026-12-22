// ─────────────────────────────────────────────
//  config.js — Configurações do JARVIS
// ─────────────────────────────────────────────

const CONFIG = {
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  EVOLUTION_API_URL: process.env.EVOLUTION_API_URL,
  EVOLUTION_API_KEY: process.env.EVOLUTION_API_KEY,
  EVOLUTION_INSTANCE: process.env.EVOLUTION_INSTANCE || "JARVIS",
  NUMERO_AUTORIZADO: process.env.NUMERO_AUTORIZADO,
  TIMEZONE: "America/Campo_Grande",
  SUPABASE_URL: process.env.SUPABASE_URL,
  // Chave anon/publishable. Com RLS ligada (migração 011) ela não dá acesso a
  // dado nenhum sozinha — aqui serve só para validar o JWT de quem chama /api.
  SUPABASE_KEY: process.env.SUPABASE_KEY,
  // Chave service_role: ignora RLS. É o que o bot do WhatsApp e os cron jobs
  // usam, porque não existe usuário logado nesses caminhos. Nunca expor no
  // frontend — quem tem essa chave tem acesso total ao banco.
  SUPABASE_SERVICE_KEY: process.env.SUPABASE_SERVICE_KEY,
};

const MESES = [
  "Janeiro","Fevereiro","Março","Abril","Maio","Junho",
  "Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"
];

const MESES_CURTOS = [
  "jan","fev","mar","abr","mai","jun",
  "jul","ago","set","out","nov","dez"
];

const DIAS_SEMANA = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];

// Nomes de modelos centralizados — trocar de LLM é uma mudança de uma linha aqui.
// rapido: textos, classificação, cálculos simples
// visao: imagens e PDFs (requer multimodal)
// audio: transcrição de voz
const MODELOS = {
  rapido: "gpt-4o-mini",
  visao: "gpt-4o",
  audio: "whisper-1",
};

module.exports = { CONFIG, MESES, MESES_CURTOS, DIAS_SEMANA, MODELOS };
