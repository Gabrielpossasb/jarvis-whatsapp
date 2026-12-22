// ─────────────────────────────────────────────
//  utils/date.js — Funções de data e hora
// ─────────────────────────────────────────────

const { CONFIG, MESES_CURTOS } = require("../config");

// Retorna o momento atual no fuso de Campo Grande (GMT-4)
function agora() {
  return new Date(new Date().toLocaleString("en-US", { timeZone: CONFIG.TIMEZONE }));
}

// Formata uma data como "DD/mmm" — ex: "29/mai"
function formatarData(date) {
  const d = date || agora();
  const dia = String(d.getDate()).padStart(2, "0");
  const mes = MESES_CURTOS[d.getMonth()];
  return `${dia}/${mes}`;
}

// Formata hora como "HH:MM" — ex: "14:30"
function formatarHora(date) {
  const d = date || agora();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// Retorna a data de amanhã formatada
function amanha() {
  const d = agora();
  d.setDate(d.getDate() + 1);
  return formatarData(d);
}

function proximoDiaSemana(diaNome, pular = false) {
  const DIAS = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
  const diaAlvo = DIAS.indexOf(diaNome.toLowerCase());
  if (diaAlvo === -1) return null;
  const d = agora();
  let diff = diaAlvo - d.getDay();
  if (diff <= 0) diff += 7;
  if (pular) diff += 7;
  d.setDate(d.getDate() + diff);
  return formatarData(d);
}

// "DD/mmm" não guarda o ano: assume o mais próximo de hoje. Usar sempre o ano
// corrente fazia "05/jan" nascer vencida em dezembro e "28/dez" nunca vencer em janeiro.
function resolverData(texto, ref) {
  const m = String(texto || "").trim().replace(/\.$/, "").toLowerCase().match(/^(\d{1,2})\/([a-zç]{3})$/);
  if (!m) return null;
  const mes = MESES_CURTOS.indexOf(m[2]);
  if (mes === -1) return null;
  const base = ref || agora();
  return [-1, 0, 1]
    .map(d => new Date(base.getFullYear() + d, mes, Number(m[1])))
    .sort((a, b) => Math.abs(a - base) - Math.abs(b - base))[0];
}

module.exports = { resolverData, agora, formatarData, formatarHora, amanha, proximoDiaSemana };
