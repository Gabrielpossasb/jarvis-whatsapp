import test from "node:test";
import assert from "node:assert/strict";
import { maisRecentePrimeiro, MESES, mesesEntre, moverPeriodo } from "./periodo.js";
import {
  contasPrevistas, economiaDoCorte, ehPagamentoDeFatura, lerParcela, lerValor, mudarValor, paraPlanejada, preverMes, statusDoPeriodo, valorNoMes,
} from "./previsao.js";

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

// ── Contas planejadas ──
const plano = (nome, valor, extra = {}) => ({
  id: "x-" + nome, tipo: "fixa", nome, categoria: "Casa", conta: null, valor, inicio: null, fim: null, ajustes: {}, dividido_com: [], cortado: false, ...extra,
});

test("dividir conta só a minha parte, em centavos", () => {
  assert.equal(valorNoMes(plano("Spotify", 31.9, { dividido_com: ["Fulano", "Beltrano"] }), "2027-01"), 10.63);
});

test("começo, fim e valor de um mês só", () => {
  const luz = plano("Luz", 300, { inicio: "2027-02", fim: "2027-04", ajustes: { "2027-03": 250 } });
  assert.deepEqual(["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map(m => valorNoMes(luz, m)), [0, 300, 250, 300, 0]);
});

test("cortar tira da previsão, mas guarda a economia e a última cobrança", () => {
  const prime = plano("Prime", 19.9, { cortado: true, ajustes: { "2027-01": 19.9 } });
  assert.deepEqual([valorNoMes(prime, "2027-01"), valorNoMes(prime, "2027-02"), economiaDoCorte(prime)], [19.9, 0, 19.9]);
  assert.equal(preverMes([], "2027-02", "2026-12", [prime]).certo, 0);
});

test("conta mexida substitui a automática em vez de somar", () => {
  const l = [g("2026-12", "Spotify", 31.9)];
  const auto = contasPrevistas(l, "2027-01", "2026-12")[0];
  const minha = { ...paraPlanejada(auto), dividido_com: ["Fulano"] };
  assert.equal(minha.id, "fixa:SPOTIFY");
  assert.equal(preverMes(l, "2027-01", "2026-12", [minha]).fixas, 15.95);
  assert.equal(preverMes(l, "2027-01", "2026-12", [{ ...minha, cortado: true }]).fixas, 0);
});

test("quando a conta planejada cai no extrato, sai da previsão", () => {
  const luz = plano("Luz", 300), l = [g("2027-01", "CONTA DE LUZ", 380), g("2027-01", "LUZIA MODAS", 10)];
  const p = preverMes(l, "2027-01", "2027-01", [luz]);
  assert.deepEqual([p.falta, p.fixas], [0, 390]);
  assert.equal(preverMes(l.slice(1), "2027-01", "2027-01", [luz]).falta, 300);
});

test("mudar o valor daqui para frente não mexe nos meses antes", () => {
  const p = mudarValor(plano("Assinatura", 120, { ajustes: { "2027-03": 1 } }), "2027-02", 60.5, false, "2026-12");
  assert.deepEqual(["2026-12", "2027-01", "2027-02", "2027-03"].map(m => valorNoMes(p, m)), [120, 120, 60.5, 60.5]);
  assert.equal(p.valor_antes, 120);
  const so = mudarValor(plano("Luz", 300), "2027-02", 0, true, "2026-12");
  assert.deepEqual([valorNoMes(so, "2027-02"), valorNoMes(so, "2027-03")], [0, 300]);
  assert.equal(contasPrevistas([], "2027-02", "2026-12", [so]).length, 1);
});

test("orçamento toma o lugar da média e é consumido pelo que já foi gasto", () => {
  const v = { tipo: "variavel" }, o = (nome, valor, categoria) => plano(nome, valor, { tipo: "orcamento", categoria });
  const planos = [o("Mercado", 300, "Alimentação"), o("Combustível", 200, "Moto"), o("Peças", 50, "Moto")];
  const passado = g("2026-11", "X", 5000, v);
  assert.equal(preverMes([passado], "2027-01", "2026-12", planos).diaADia, 550);
  const l = [passado, g("2027-01", "ATACADAO", 390.5, { ...v, categoria: "Alimentação" }), g("2027-01", "POSTO", 40, { ...v, categoria: "Moto" }), g("2027-01", "AMAZON", 26.1, { ...v, categoria: "Compras" })];
  assert.equal(preverMes(l, "2027-01", "2026-12", planos).diaADia, 666.6);
});

test("lê valor digitado do jeito brasileiro", () => {
  assert.deepEqual(["1.234,56", "60,50", "60.50", "1.500", "R$ 300", "0", "", "abc", "-5", "1,2,3"].map(lerValor), [1234.56, 60.5, 60.5, 1500, 300, 0, null, null, null, null]);
});

test("ganho planejado toma o lugar da média e é consumido pelo que já entrou", () => {
  const o = (nome, valor, categoria, extra) => plano(nome, valor, { tipo: "ganho", categoria, ...extra });
  const e = (mes, valor, categoria) => g(mes, "ENTRADA", valor, { natureza: "ganho", tipo: "variavel", categoria });
  const planos = [o("Entregas", 1600, "Entrega"), o("Ajuda", 100, "Pix", { fim: "2027-01" })], passado = e("2026-11", 900, "Entrega");
  const ganhos = (l, alvo, p = planos) => preverMes([passado, ...l], alvo, "2026-12", p).ganhos;
  assert.deepEqual([ganhos([], "2027-01", []), ganhos([], "2027-01"), ganhos([], "2027-02")], [900, 1700, 1600]);
  assert.equal(ganhos([e("2027-01", 500, "Entrega"), e("2027-01", 200, "Pix"), e("2027-01", 50, "Outros")], "2027-01"), 1850);
  assert.equal(preverMes([], "2027-01", "2026-12", planos).certo, 0);
});
