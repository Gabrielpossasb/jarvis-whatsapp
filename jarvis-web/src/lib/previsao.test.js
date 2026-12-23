import test from "node:test";
import assert from "node:assert/strict";
import { maisRecentePrimeiro, MESES, mesesEntre, moverPeriodo } from "./periodo.js";
import { contasPrevistas, ehPagamentoDeFatura, lerParcela, preverMes, statusDoPeriodo } from "./previsao.js";

let id = 0;
const g = (periodo, descricao, valor, extra = {}) => ({
  id: ++id, mes: MESES[Number(periodo.slice(5)) - 1], ano: Number(periodo.slice(0, 4)), data: "10/xxx",
  descricao, valor, tipo: "fixa", natureza: "gasto", meio_pagamento: "Nubank", categoria: "Outros", ...extra,
});
const nomes = lista => lista.map(c => c.nome + (c.total ? ` ${c.numero}/${c.total}` : ""));

test("conta fixa se repete em todos os meses à frente", () => {
  const l = [g("2026-12", "NETFLIX", 40)];
  for (const p of ["2027-01", "2027-02", "2027-06"]) assert.deepEqual(nomes(contasPrevistas(l, p, "2026-12")), ["NETFLIX"]);
});

test("usa o último valor da conta fixa", () => {
  const l = [g("2026-11", "Academia", 120), g("2026-12", "ACADEMIA", 60.5)];
  assert.equal(contasPrevistas(l, "2027-01", "2026-12")[0].valor, 60.5);
});

test("conta fixa que não veio no último mês fechado sai da previsão", () => {
  const l = [g("2026-10", "HBO", 30), g("2026-11", "NETFLIX", 40)];
  assert.deepEqual(nomes(contasPrevistas(l, "2027-01", "2026-12")), ["NETFLIX"]);
});

test("extrato que ainda não chegou não cancela as contas daquela conta", () => {
  const l = [g("2026-10", "SPOTIFY", 20, { meio_pagamento: "Mercado Pago" }), g("2026-11", "NETFLIX", 40)];
  assert.deepEqual(nomes(contasPrevistas(l, "2026-12", "2026-12")), ["NETFLIX", "SPOTIFY"]);
});

test("parcela anda um mês por vez, atravessa o ano e acaba", () => {
  const l = [g("2026-12", "MERCADO LIVRE-4/6", 100, { tipo: "variavel" })];
  assert.deepEqual(nomes(contasPrevistas(l, "2027-01", "2026-12")), ["MERCADO LIVRE 5/6"]);
  assert.deepEqual(nomes(contasPrevistas(l, "2027-02", "2026-12")), ["MERCADO LIVRE 6/6"]);
  assert.deepEqual(contasPrevistas(l, "2027-03", "2026-12"), []);
});

test("a mesma compra em vários meses conta uma parcela só; duas compras contam duas", () => {
  const l = [g("2026-11", "LOJA-1/5", 50), g("2026-12", "LOJA-2/5", 50), g("2026-12", "LOJA-1/5", 30)];
  assert.equal(preverMes(l, "2027-01", "2026-12").parcelas, 80);
});

test("quando o lançamento entra, a previsão dele sai e o total não muda", () => {
  const antes = [g("2026-12", "NETFLIX", 40), g("2026-12", "LOJA-2/5", 50)];
  const depois = [...antes, g("2027-01", "NETFLIX", 40), g("2027-01", "LOJA-3/5", 50)];
  const a = preverMes(antes, "2027-01", "2026-12"), b = preverMes(depois, "2027-01", "2027-01");
  assert.equal(a.falta, 90);
  assert.equal(b.falta, 0);
  assert.equal(a.certo, b.certo);
});

test("pagamento da fatura não entra, parcela da fatura entra", () => {
  assert.ok(ehPagamentoDeFatura({ descricao: "Pagamento da fatura" }));
  assert.ok(ehPagamentoDeFatura({ descricao: "FATURA MERCADO PAGO" }));
  assert.ok(!ehPagamentoDeFatura({ descricao: "PARCELA DA FATURA DE JUNHO-2/6" }));
  assert.deepEqual(contasPrevistas([g("2026-12", "FATURA NUBANK", 900)], "2027-01", "2026-12"), []);
});

test("data no fim do nome não vira parcela", () => {
  assert.equal(lerParcela({ descricao: "PIX JOAO 05/12", tipo: "variavel" }), null);
  assert.equal(lerParcela({ descricao: "LOJA-7/6", tipo: "fixa" }), null);
  assert.deepEqual(lerParcela({ descricao: "LOJA - 03/10", tipo: "variavel" }), { nome: "LOJA", numero: 3, total: 10 });
});

test("sobra usa a média dos meses fechados, sem erro de centavos", () => {
  const v = { tipo: "variavel" };
  const l = [
    g("2026-10", "SALARIO", 1000, { natureza: "ganho" }), g("2026-11", "SALARIO", 2000, { natureza: "ganho" }),
    g("2026-10", "MERCADO", 100.1, v), g("2026-11", "MERCADO", 200.2, v), g("2026-11", "NETFLIX", 40.1),
    g("2026-12", "MERCADO", 9999, v),
  ];
  const p = preverMes(l, "2027-01", "2026-12");
  assert.deepEqual([p.mesesDaMedia, p.ganhos, p.diaADia, p.certo, p.sobra], [2, 1500, 150.15, 40.1, 1309.75]);
});

test("na virada, a previsão vira atual e o atual vira concluído", () => {
  assert.deepEqual(["2026-12", "2027-01", "2027-02"].map(p => statusDoPeriodo(p, "2026-12")), ["atual", "previsao", "previsao"]);
  assert.deepEqual(["2026-12", "2027-01", "2027-02"].map(p => statusDoPeriodo(p, "2027-01")), ["concluido", "atual", "previsao"]);
  assert.equal(moverPeriodo("2026-12", 1), "2027-01");
  assert.equal(mesesEntre("2026-11", "2027-02"), 3);
});

test("sem lançamento nenhum não quebra", () => {
  const p = preverMes([], "2027-01", "2026-12");
  assert.deepEqual([p.contas.length, p.certo, p.sobra, p.mesesDaMedia], [0, 0, 0, 0]);
});

test("ordena por data com fatura de dois meses e parcela antiga", () => {
  const ordem = (mes, datas) => datas.map(data => ({ data, mes })).sort(maisRecentePrimeiro).map(x => x.data);
  assert.deepEqual(ordem("Dezembro", ["21/mai", "05/dez", "28/nov", "22/mar"]), ["05/dez", "28/nov", "21/mai", "22/mar"]);
  assert.deepEqual(ordem("Janeiro", ["28/dez", "03/jan", "17/jul"]), ["03/jan", "28/dez", "17/jul"]);
  assert.deepEqual(ordem("Dezembro", ["02/jan", "30/dez"]), ["02/jan", "30/dez"]);
});
