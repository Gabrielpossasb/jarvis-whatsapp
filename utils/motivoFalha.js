// ─────────────────────────────────────────────
//  utils/motivoFalha.js — Traduz a falha de um serviço para quem usa o app
// ─────────────────────────────────────────────

// Aceita erro do SDK da OpenAI (err.status) e do axios (err.response). Nunca
// repassa o texto original de um erro da OpenAI: ele traz pedaço da chave.
function motivoFalha(err) {
  const status = err?.status || err?.response?.status;
  const codigo = err?.code || err?.error?.code || err?.response?.data?.error?.code;
  if (status === 401 || status === 403) return "A chave da OpenAI foi recusada. Confira OPENAI_API_KEY no Render.";
  if (status === 429 && codigo === "rate_limit_exceeded") return "A OpenAI está recebendo pedidos demais agora. Tente de novo em um minuto.";
  if (status === 429) return "A conta da OpenAI está sem crédito ou atingiu o limite de uso. Confira em platform.openai.com, na parte de Billing.";
  if (status >= 500) return "A OpenAI está fora do ar no momento. Tente de novo em alguns minutos.";
  if (status) return `A OpenAI não aceitou o pedido (código ${status}).`;
  if (/timeout|timed out|ECONN|ENOTFOUND|fetch failed|Connection error/i.test(`${codigo || ""} ${err?.message || ""}`)) return "O servidor não conseguiu falar com um serviço externo. Tente de novo em instantes.";
  // Sem status não é da OpenAI: quase sempre o banco, e a mensagem ajuda a achar.
  return `O servidor falhou: ${String(err?.message || "erro desconhecido").slice(0, 160)}`;
}

module.exports = { motivoFalha };
