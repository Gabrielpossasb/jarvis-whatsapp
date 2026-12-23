// Mês de um lançamento, sem depender do Supabase (dá para testar com node --test).
export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Período = "2026-12": ordena como texto e não mistura anos.
// Sem `ano` (migration 014 ainda não rodada) tudo é de 2026.
export function periodoDe(g) {
  const i = MESES.indexOf(g.mes);
  return i === -1 ? null : `${g.ano || 2026}-${String(i + 1).padStart(2, "0")}`;
}
export function periodoAtual() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function moverPeriodo(p, passo) {
  const [a, m] = p.split("-").map(Number);
  const d = new Date(a, m - 1 + passo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export function mesesEntre(a, b) {
  const [[a1, m1], [a2, m2]] = [a, b].map(p => p.split("-").map(Number));
  return (a2 - a1) * 12 + (m2 - m1);
}
export const nomePeriodo = p => `${MESES[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;

const MESES_CURTOS = MESES.map(m => m.slice(0, 3).toLowerCase());

// `data` é "DD/mmm". Uma fatura junta dias de dois meses, e na de janeiro o
// "28/dez" vem antes do "03/jan": conta a distância até o mês do lançamento.
function ordemDaData(g) {
  const m = String(g.data || "").toLowerCase().match(/^(\d{1,2})\/([a-zç]{3})/);
  if (!m) return -Infinity;
  let dif = MESES_CURTOS.indexOf(m[2]) - MESES.indexOf(g.mes);
  // Parcela traz a data da compra, que pode ser de quase um ano atrás.
  if (dif > 2) dif -= 12;
  if (dif < -9) dif += 12;
  return dif * 31 + Number(m[1]);
}
export const maisRecentePrimeiro = (a, b) => ordemDaData(b) - ordemDaData(a);
