// ─────────────────────────────────────────────
//  services/notificar.js — Aviso ao usuário (push + WhatsApp)
// ─────────────────────────────────────────────

const { CONFIG } = require("../config");
const { enviarPush } = require("./push");
const { enviarMensagem } = require("./evolution");

// O push é o canal principal; o WhatsApp é um extra que nunca pode derrubá-lo.
// Já derrubou: a Evolution passou a responder 404 e, como vinha primeiro,
// nenhum lembrete chegou ao celular por semanas.
async function notificar({ titulo, corpo, whatsapp }) {
  let erroPush = null;
  try {
    await enviarPush(titulo, corpo);
  } catch (err) {
    erroPush = err;
  }

  if (whatsapp && CONFIG.EVOLUTION_API_URL && CONFIG.NUMERO_AUTORIZADO) {
    try {
      await enviarMensagem(CONFIG.NUMERO_AUTORIZADO, whatsapp);
    } catch (err) {
      console.error("WhatsApp falhou (push não é afetado):", err.message);
    }
  }

  if (erroPush) throw erroPush;
}

module.exports = { notificar };
