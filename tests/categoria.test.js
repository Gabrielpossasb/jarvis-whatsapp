jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("../services/categorias", () => ({
  getCategorias: jest.fn(async tipo => (tipo === "ganho" ? { "Salário": "x" } : { "Alimentação": "x", Moto: "x", Casa: "x", Outros: "x" })),
}));
jest.mock("../services/openai", () => ({ escolherCategoriaIA: jest.fn() }));

const { supabase } = require("../services/supabase");
const { escolherCategoriaIA } = require("../services/openai");
const { handleEscolherCategoria } = require("../handlers/categoria");

async function dizer(texto, extra = {}) {
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(j) { this.corpo = j; } };
  await handleEscolherCategoria({ body: { descricao: "LOJA X", valor: 50, texto, ...extra } }, res);
  return res;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  supabase.from.mockReturnValue({ select: () => ({ eq: async () => ({ data: [{ nome: "Mercado", categoria: "Alimentação" }, { nome: "X", categoria: "Apagada" }], error: null }) }) });
});
afterEach(() => console.error.mockRestore());

test.each(["Moto", "é da moto", "categoria moto", "isso foi da moto."])("%s: usa o nome dito, sem IA", async t => {
  expect((await dizer(t)).corpo).toEqual({ categoria: "Moto", opcoes: [] });
  expect(escolherCategoriaIA).not.toHaveBeenCalled();
});

test("pelo sentido, com as metas como pista", async () => {
  escolherCategoriaIA.mockResolvedValue({ categoria: "alimentacao", certeza: true });
  expect((await dizer("comprei arroz no mercado")).corpo.categoria).toBe("Alimentação");
  expect(escolherCategoriaIA.mock.calls[0][0].metas).toEqual([{ nome: "Mercado", categoria: "Alimentação" }]);
});

test("sem certeza não escolhe, só sugere", async () => {
  escolherCategoriaIA.mockResolvedValue({ categoria: "Casa", certeza: false, opcoes: ["Moto", "Casa", "Inventada"] });
  expect((await dizer("comprei uma peça")).corpo).toEqual({ categoria: null, opcoes: ["Casa", "Moto"] });
});

test("categoria que não existe é descartada", async () => {
  escolherCategoriaIA.mockResolvedValue({ categoria: "Viagem", certeza: true });
  expect((await dizer("passagem de ônibus")).corpo).toEqual({ categoria: null, opcoes: [] });
});

test("ganho usa as categorias de ganho", async () => {
  expect((await dizer("salário", { natureza: "ganho" })).corpo.categoria).toBe("Salário");
});

test("IA fora do ar ou sem texto", async () => {
  escolherCategoriaIA.mockRejectedValue(new Error("x"));
  expect((await dizer("comprei uma peça")).codigo).toBe(500);
  expect((await dizer(" ")).codigo).toBe(400);
});
