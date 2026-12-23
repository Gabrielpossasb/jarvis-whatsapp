const { encontrarProduto, lerQuantidade } = require("../utils/produtos");

const PRODUTOS = ["Abacaxi", "Abacaxi c/ Hortelã", "Mangaba", "Açaí em pote 500ml", "Açaí em pote 1L", "Maracujá"].map(nome => ({ nome }));
const achar = nome => encontrarProduto(nome, PRODUTOS).produto?.nome ?? null;

test("casa por palavra inteira, sem trocar por produto parecido", () => {
  expect(achar("Abacaxi")).toBe("Abacaxi");
  expect(achar("abacaxi hortela")).toBe("Abacaxi c/ Hortelã");
  expect(achar("Polpa de maracujás")).toBe("Maracujá");
  expect(achar("açaí 500 ml")).toBe("Açaí em pote 500ml");
  expect(achar("manga")).toBeNull();
  expect(achar("abacaxi gengibre")).toBeNull();
  expect(achar("polpa")).toBeNull();
});

test("na dúvida entre dois, devolve as opções em vez de escolher", () => {
  expect(encontrarProduto("açaí", PRODUTOS)).toEqual({
    produto: null, opcoes: [{ nome: "Açaí em pote 500ml" }, { nome: "Açaí em pote 1L" }],
  });
});

test("lê quantidade no formato brasileiro", () => {
  expect(["5", "3,5", "2.5", "1.500", "1.250,5", "0.500", "12."].map(lerQuantidade)).toEqual([5, 3.5, 2.5, 1500, 1250.5, 0.5, 12]);
  expect(lerQuantidade("1.2.3")).toBeNaN();
});
