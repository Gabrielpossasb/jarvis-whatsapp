// Regras compartilhadas por Lançamentos e Financeiro (tabela `gastos`).
import { supabase } from "./supabase";

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MESES_CURTOS = MESES.map(m => m.slice(0, 3).toLowerCase());

const CORES_CAT = {
  "Assinaturas": "#6c5fff", "Cartão/Fatura": "#f87171",
  "Dívidas/Empréstimo": "#fb923c", "Transporte": "#34d399",
  "Alimentação": "#fbbf24", "Relacionamento": "#f472b6",
  "Presentes": "#a78bfa", "Cuidados Pessoais": "#38bdf8",
  "Saúde": "#4ade80", "Outros": "#94a3b8",
  "Salário": "#10b981", "Freela": "#06b6d4",
  "iFood (Entrega)": "#84cc16", "Transferência recebida": "#22d3ee",
  "Outros ganhos": "#a3e635",
};
export const corDaCategoria = c => CORES_CAT[c] || "#94a3b8";

export const fmt = v => {
  const n = Number(v || 0);
  return `${n < 0 ? "-" : ""}R$ ${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const ehGanho = g => g.natureza === "ganho";
export const ehFixa = g => g.tipo === "fixa";
export const somar = lista => lista.reduce((s, g) => s + Number(g.valor || 0), 0);

export const SEM_CONTA = "Sem conta";
export const contaDe = g => g.meio_pagamento || SEM_CONTA;
export const iconeConta = c => (c === "Nubank" ? "💜" : c === "Mercado Pago" ? "🟡" : "▫️");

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
export const nomePeriodo = p => `${MESES[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;

// Do primeiro mês com lançamento até o atual (ou o último lançado), sem buracos.
export function listarPeriodos(gastos) {
  const atual = periodoAtual();
  const todos = [...gastos.map(periodoDe).filter(Boolean), atual].sort();
  const lista = [];
  for (let p = todos[0]; p <= todos[todos.length - 1]; p = moverPeriodo(p, 1)) lista.push(p);
  return lista;
}

// `data` é "DD/mmm". Uma fatura junta dias de dois meses, e na de janeiro o
// "28/dez" vem antes do "03/jan": conta a distância até o mês do lançamento.
function ordemDaData(g) {
  const m = String(g.data || "").toLowerCase().match(/^(\d{1,2})\/([a-zç]{3})/);
  if (!m) return -Infinity;
  let dif = MESES_CURTOS.indexOf(m[2]) - MESES.indexOf(g.mes);
  if (dif > 6) dif -= 12;
  if (dif < -6) dif += 12;
  return dif * 31 + Number(m[1]);
}
export const maisRecentePrimeiro = (a, b) => ordemDaData(b) - ordemDaData(a);

// Em páginas: a API devolve no máximo 1000 linhas por vez.
export async function buscarGastos() {
  const PAGINA = 1000;
  const todos = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await supabase.from("gastos").select("*").order("id").range(inicio, inicio + PAGINA - 1);
    if (error) throw error;
    todos.push(...data);
    if (data.length < PAGINA) return todos;
  }
}

// O que não é Mercado Pago sai da conta na hora; o Mercado Pago é fatura.
export function resumir(lista) {
  const gastos = lista.filter(g => !ehGanho(g));
  const fatura = somar(gastos.filter(g => contaDe(g) === "Mercado Pago"));
  const total = somar(gastos);
  const ganhos = somar(lista.filter(ehGanho));
  const fixas = somar(gastos.filter(ehFixa));
  return { ganhos, fatura, conta: total - fatura, total, fixas, variaveis: total - fixas, saldoConta: ganhos - (total - fatura) };
}
