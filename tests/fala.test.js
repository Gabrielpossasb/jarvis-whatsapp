// O texto arrumado vira gasto no banco sem outra conferência: aqui se garante
// que a IA não consegue trocar um valor sem a pessoa ver.

jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("../services/categorias", () => ({ listarTodas: jest.fn(async () => [{ nome: "Moto" }]) }));
jest.mock("../services/openai", () => ({ arrumarFalaIA: jest.fn() }));

const { supabase } = require("../services/supabase");
const { arrumarFalaIA } = require("../services/openai");
const { arrumarFala, handleArrumarFala } = require("../handlers/fala");
const { conferirFala, lerNumeros } = require("../utils/conferirFala");

describe("lerNumeros", () => {
  test.each([
    ["trinta e cinco reais", [35]], ["quinze e noventa", [15, 90]], ["cento e vinte e três", [123]],
    ["mil e quinhentos", [1500]], ["dois mil trezentos e dez", [2310]], ["2 mil", [2000]], ["R$ 1.234,56", [1234.56]],
    ["trinta não quarenta", [30, 40]], ["2,5 kg e 3 de coco", [2.5, 3]], ["cem de gasolina", [100]], ["nada aqui", []],
    ["vinte vinte e cinco", [20, 25]], ["às 10:30", [10, 30]],
  ])("%s", (t, n) => expect(lerNumeros(t)).toEqual(n));
});

describe("conferirFala aceita", () => {
  test.each([
    ["é gastei é cinquenta não foi quarenta reais de de gasolina", "Gastei R$ 50, não, foi R$ 40 de gasolina."],
    ["gastei trinta reais e cinquenta centavos", "Gastei R$ 30,50."],
    ["paguei quinze e noventa no lanche", "Paguei R$ 15,90 no lanche."],
    ["vendi duas poucas de morango e três de coco", "Vendi 2 polpas de morango e 3 de coco."],
    ["vendi dois quilos e meio de uva", "Vendi 2,5 kg de uva."],
    ["comprei um lanche de vinte", "Comprei lanche de R$ 20."],
    ["gastei 50 50 reais no mercado", "Gastei R$ 50 no mercado."],
    ["não comprei o leite ainda", "Ainda não comprei o leite."],
    ["mil e duzentos do aluguel", "R$ 1.200 do aluguel."],
  ])("%s", (a, b) => expect(conferirFala(a, b)).toBeNull());
});

describe("conferirFala desconfia", () => {
  test.each([
    ["gastei trinta no posto", "Gastei R$ 40 no posto.", "40"],
    ["gastei trinta no posto", "Gastei R$ 300 no posto.", "300"],
    ["gastei cinquenta não foi quarenta de gasolina", "Gastei R$ 40 de gasolina.", "50"],
    ["gastei trinta e cinco", "Gastei R$ 30,05.", "30,05"],
    ["gastei vinte no posto e dez no mercado", "Gastei R$ 30.", "30"],
    ["gastei vinte no posto e dez no mercado", "Gastei R$ 20 no posto.", "10"],
    ["gastei no posto hoje", "Gastei R$ 50 no posto hoje.", "50"],
    ["não paguei a conta de luz", "Paguei a conta de luz.", "não"],
  ])("%s → %s", (a, b, trecho) => expect(conferirFala(a, b)).toContain(trecho));
});

describe("arrumarFala", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => {});
    const q = { select: () => q, eq: () => q, then: (ok, erro) => Promise.resolve({ data: [{ nome: "Morango", disciplina: "Cálculo" }], error: null }).then(ok, erro) };
    supabase.from.mockReturnValue(q);
  });
  afterEach(() => console.error.mockRestore());

  test("devolve o texto arrumado e usa os nomes da pessoa", async () => {
    arrumarFalaIA.mockResolvedValue({ texto: " Vendi 2 polpas de morango. ", duvida: null });
    expect(await arrumarFala("vendi duas poucas de morango")).toEqual({ texto: "Vendi 2 polpas de morango.", duvida: null });
    expect(arrumarFalaIA.mock.calls[0][1]).toEqual({ categorias: ["Moto"], produtos: ["Morango"], disciplinas: ["Cálculo"] });
  });

  test("se a IA mexer num valor, vale o que foi dito", async () => {
    arrumarFalaIA.mockResolvedValue({ texto: "Gastei R$ 13 no posto.", duvida: null });
    expect(await arrumarFala("gastei trinta no posto")).toMatchObject({ texto: "gastei trinta no posto", duvida: null, motivo: expect.stringContaining("13") });
  });

  test("dúvida da IA chega à pessoa", async () => {
    arrumarFalaIA.mockResolvedValue({ texto: "Gastei 15 ou 50.", duvida: "Foi 15 ou 50?" });
    expect((await arrumarFala("gastei quinze ou cinquenta")).duvida).toBe("Foi 15 ou 50?");
  });

  test.each([
    ["erro", () => arrumarFalaIA.mockRejectedValue(new Error("timeout"))],
    ["resposta vazia", () => arrumarFalaIA.mockResolvedValue({ texto: "" })],
    ["resposta sem texto", () => arrumarFalaIA.mockResolvedValue({})],
    ["texto inventado", () => arrumarFalaIA.mockResolvedValue({ texto: "Claro! ".repeat(20) })],
  ])("%s: segue o que foi dito", async (_, preparar) => {
    preparar();
    expect(await arrumarFala("gastei trinta no posto")).toEqual({ texto: "gastei trinta no posto", duvida: null, motivo: expect.any(String) });
  });

  test("confirmação curta não passa pela IA", async () => {
    for (const t of ["sim", "não", "tudo certo"]) expect((await arrumarFala(t)).texto).toBe(t);
    expect(arrumarFalaIA).not.toHaveBeenCalled();
  });

  test("sem texto recusa", async () => {
    const res = { status: jest.fn(() => res), json: jest.fn() };
    await handleArrumarFala({ body: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
});
