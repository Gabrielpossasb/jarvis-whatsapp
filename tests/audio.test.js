jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("axios");
process.env.OPENAI_API_KEY = "chave-de-teste";

const axios = require("axios");
const { nomeArquivoAudio } = require("../services/openai");
const { handleTranscricaoAudio } = require("../handlers/webhook");

function chamar(body) {
  const res = { codigo: 200, status(c) { this.codigo = c; return this; }, json(j) { this.corpo = j; return this; } };
  return handleTranscricaoAudio({ body }, res).then(() => res);
}

beforeEach(() => { jest.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());

test("nome do arquivo acompanha o formato real", () => {
  expect(nomeArquivoAudio("audio/wav")).toBe("audio.wav");
  expect(nomeArquivoAudio("audio/webm;codecs=opus")).toBe("audio.webm");
  expect(nomeArquivoAudio("audio/mp4")).toBe("audio.mp4");
  expect(nomeArquivoAudio("audio/ogg; codecs=opus")).toBe("audio.ogg");
  expect(nomeArquivoAudio(undefined)).toBe("audio.ogg");
});

test("devolve o texto transcrito", async () => {
  axios.post.mockResolvedValue({ data: { text: "comprar leite" } });
  expect((await chamar({ base64: "AAAA", mimetype: "audio/wav" })).corpo).toEqual({ texto: "comprar leite" });
});

test("explica a falha sem vazar a chave na resposta nem no log", async () => {
  axios.post.mockRejectedValue(Object.assign(new Error("Request failed"), {
    config: { headers: { Authorization: "Bearer chave-de-teste" } },
    response: { status: 429, data: { error: { message: "quota" } } },
  }));
  const res = await chamar({ base64: "AAAA", mimetype: "audio/wav" });
  expect(res.codigo).toBe(500);
  expect(res.corpo.erro).toMatch(/sem crédito/);
  expect(JSON.stringify([res.corpo, console.error.mock.calls])).not.toContain("chave-de-teste");
});
