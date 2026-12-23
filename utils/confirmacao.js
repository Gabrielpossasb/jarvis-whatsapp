// ─────────────────────────────────────────────
//  utils/confirmacao.js — Lê a resposta a "o que deseja fazer com o extrato?"
// ─────────────────────────────────────────────

const { MESES } = require("../config");

const semAcento = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const CANCELA = new Set(["nao", "n", "cancelar", "cancela", "cancele", "cancel"]);
const CONFIRMA = new Set(["sim", "s", "ss", "tudo", "todas", "todos", "pode", "confirmar", "confirma", "confirmo", "ok"]);
const ACOMPANHA = new Set([
  "adicionar", "adiciona", "adicione", "importar", "importa", "por", "favor", "certo", "isso", "claro",
  "quero", "ser", "so", "somente", "apenas", "e", "o", "os", "as", "numero", "numeros", "novas", "transacoes",
]);

// Compara palavra inteira: procurar "s" no meio do texto fazia "agosto" e
// "não, espera" importarem o extrato todo. Confirmar e escolher exigem que a
// frase inteira seja conhecida; na dúvida devolve "nao_entendi" e nada é gravado.
function lerRespostaExtrato(texto) {
  const limpo = semAcento(texto);
  const palavras = limpo.match(/[a-z]+|\d+/g) || [];

  const mes = MESES.find(m => palavras.includes(semAcento(m)));
  if (mes) return { acao: "mes", mes };

  if (palavras.some(p => CANCELA.has(p))) return { acao: "cancelar" };

  const numeros = palavras.filter(p => /^\d+$/.test(p)).map(Number);
  const conhecida = palavras.every(p => /^\d+$/.test(p) || CONFIRMA.has(p) || ACOMPANHA.has(p));
  // "1-3" pode ser intervalo: melhor perguntar do que importar só o 1 e o 3.
  if (!conhecida || /\d\s*[-–.]\s*\d/.test(limpo)) return { acao: "nao_entendi" };

  if (numeros.length) return { acao: "escolher", numeros: [...new Set(numeros)] };
  if (palavras.some(p => CONFIRMA.has(p)) || /^\W*adicionar\W*$/.test(limpo)) return { acao: "confirmar" };
  return { acao: "nao_entendi" };
}

module.exports = { lerRespostaExtrato };
