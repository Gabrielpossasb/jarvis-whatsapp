const { anoDoMes, mesDaData } = require("../utils/date");

describe("anoDoMes", () => {
  const jan = new Date(2027, 0, 5);
  const dez = new Date(2026, 11, 28);
  test.each([
    ["Dezembro", jan, 2026], ["Janeiro", jan, 2027], ["Março", jan, 2027], ["Agosto", jan, 2026],
    ["Janeiro", dez, 2027], ["Dezembro", dez, 2026], ["Maio", dez, 2026],
  ])("%s visto em %s é de %i", (mes, ref, ano) => expect(anoDoMes(mes, ref)).toBe(ano));
});

test("mesDaData usa o mês da compra e aceita texto ilegível", () => {
  expect(mesDaData("30/nov")).toBe("Novembro");
  expect(mesDaData("ontem")).toBeNull();
  expect(mesDaData(undefined)).toBeNull();
});
