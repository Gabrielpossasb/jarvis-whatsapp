const { motivoFalha } = require("../utils/motivoFalha");

test.each([
  [{ status: 401, message: "Incorrect API key provided: sk-abc123" }, /chave da OpenAI/],
  [{ response: { status: 401 }, message: "x" }, /chave da OpenAI/],
  [{ status: 429, code: "insufficient_quota" }, /sem crédito/],
  [{ status: 429, code: "rate_limit_exceeded" }, /um minuto/],
  [{ status: 503 }, /fora do ar/],
  [{ status: 404, message: "model sk-abc" }, /código 404/],
  [{ message: "Request timed out." }, /serviço externo/],
  [{ code: "42703", message: 'column "ano" does not exist' }, /column "ano"/],
  [undefined, /desconhecido/],
])("%j", (err, esperado) => {
  expect(motivoFalha(err)).toMatch(esperado);
  expect(motivoFalha(err)).not.toContain("sk-");
});
