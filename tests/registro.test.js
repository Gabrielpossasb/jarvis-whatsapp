jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
const { supabase } = require("../services/supabase");
const { registrarRota, handleRegistrar, handleListarRegistro, lerAparelho, resumir } = require("../services/registro");

const insert = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  insert.mockResolvedValue({ error: null });
  supabase.from.mockReturnValue({ insert });
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => console.error.mockRestore());

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const novaRes = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json: jest.fn() });

test.each([
  [IPHONE, "iPhone 18.1 Safari 18"],
  ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", "iPhone 18.1"],
  ["Mozilla/5.0 (Linux; Android 14; SM-A546E) Chrome/140.0 Mobile", "Android 14 Chrome 140"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64) Chrome/140.0", "Computador Chrome 140"],
  [undefined, "Computador"],
])("aparelho %#", (ua, nome) => expect(lerAparelho(ua)).toBe(nome));

test("não guarda o áudio, só o tamanho", () => {
  expect(resumir({ base64: "AAAA".repeat(100), mimetype: "audio/wav" })).toEqual({ bytes: 300, mimetype: "audio/wav" });
  expect(resumir({ texto: "x".repeat(5000) }).texto.length).toBeLessThan(1600);
});

test("anota entrada, saída e erro sem mudar a resposta", () => {
  const res = novaRes(), enviar = res.json;
  registrarRota("chat")({ headers: { "user-agent": IPHONE }, body: { texto: "oi" } }, res, () => {});
  res.status(500).json({ erro: "sem crédito" });
  expect(enviar).toHaveBeenCalledWith({ erro: "sem crédito" });
  expect(insert.mock.calls[0][0]).toMatchObject({ etapa: "chat", aparelho: "iPhone 18.1 Safari 18", erro: "sem crédito", dados: { entrou: { texto: "oi" } } });
});

test("registro quebrado não atrapalha quem responde", async () => {
  insert.mockRejectedValue(new Error("x"));
  const res = novaRes(), enviar = res.json;
  registrarRota("chat")({ headers: {}, body: {} }, res, () => {});
  res.json({ texto: "oi" });
  await new Promise(setImmediate);
  expect(enviar).toHaveBeenCalledWith({ texto: "oi" });
});

test("evento da tela, e lista sem a tabela", async () => {
  const res = novaRes();
  await handleRegistrar({ headers: {}, body: { etapa: "gravou", dados: { bytes: 10 } } }, res);
  expect(insert.mock.calls[0][0].etapa).toBe("tela: gravou");
  const q = { select: () => q, order: () => q, limit: async () => ({ data: null, error: { code: "PGRST205" } }) };
  supabase.from.mockReturnValue(q);
  await handleListarRegistro({}, res);
  expect(res.json).toHaveBeenLastCalledWith({ erro: expect.stringContaining("017") });
});
