// Resposta ao extrato pendente: um engano aqui grava lançamentos que o usuário não pediu.

jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("../services/pending-states", () => ({ obterEstado: jest.fn(), salvarEstado: jest.fn(), deletarEstado: jest.fn() }));
jest.mock("../services/evolution", () => ({ enviarMensagem: jest.fn(), baixarMidia: jest.fn() }));
jest.mock("../services/openai", () => ({
  extrairDados: jest.fn(), revisarCategorias: jest.fn(), transcreverAudio: jest.fn(),
  analisarImagem: jest.fn(), analisarPDF: jest.fn(), extrairExtratoTexto: jest.fn(),
  extrairExtrato: jest.fn(), extrairEventoFaculdadeIA: jest.fn(),
  extrairPlanoFaculdadeIA: jest.fn(), calcularMediaFaculdadeIA: jest.fn(),
}));
jest.mock("../services/tarefas", () => ({
  adicionarGasto: jest.fn(), adicionarTarefa: jest.fn(),
  buscarTarefasPorPeriodo: jest.fn(), buscarTodasTarefas: jest.fn(),
  buscarTarefasConcluidasHoje: jest.fn(), concluirTarefa: jest.fn(),
  concluirTarefaDoDia: jest.fn(), excluirTarefa: jest.fn(),
  alterarCategoriaTarefa: jest.fn(), alterarTarefa: jest.fn(),
}));
jest.mock("../services/categorias", () => ({
  getCategorias: jest.fn(), getListaCategorias: jest.fn(), adicionarCategoria: jest.fn(), getEmoji: jest.fn(),
}));
jest.mock("../utils/similarity", () => ({ encontrarSimilar: jest.fn() }));
jest.mock("../utils/coresFaculdade", () => ({ corParaDisciplina: jest.fn() }));

const { supabase } = require("../services/supabase");
const { obterEstado, salvarEstado, deletarEstado } = require("../services/pending-states");
const { extrairDados } = require("../services/openai");
const { handleWebChat } = require("../handlers/webhook");
const { lerRespostaExtrato } = require("../utils/confirmacao");

describe("lerRespostaExtrato", () => {
  test.each([
    "sim", "s", "Sim.", "✅ Sim", "tudo", "adicionar tudo", "pode", "pode adicionar tudo", "confirmar", "sim, por favor",
  ])("%s confirma", t => expect(lerRespostaExtrato(t).acao).toBe("confirmar"));

  test.each(["não", "n", "❌ Não", "cancelar", "não, espera", "não pode"])(
    "%s cancela", t => expect(lerRespostaExtrato(t).acao).toBe("cancelar"));

  test.each([["agosto", "Agosto"], ["muda para setembro", "Setembro"], ["é de março", "Março"], ["marco", "Março"], ["não, é de agosto", "Agosto"]])(
    "%s muda o mês", (t, mes) => expect(lerRespostaExtrato(t)).toEqual({ acao: "mes", mes }));

  test.each([["1,3", [1, 3]], ["1 e 3", [1, 3]], ["adicionar 2", [2]], ["só 1, 1", [1]]])(
    "%s escolhe", (t, numeros) => expect(lerRespostaExtrato(t)).toEqual({ acao: "escolher", numeros }));

  test.each(["espera", "gastei 50 no mercado", "tarefas de hoje", "tudo menos 2", "1-3", "quais são?", ""])(
    "%s não grava nada", t => expect(lerRespostaExtrato(t).acao).toBe("nao_entendi"));
});

describe("extrato pendente no chat", () => {
  const novas = [
    { data: "02/jul", descricao: "MERCADO", valor: 50, mes: "Julho" },
    { data: "03/jul", descricao: "UBER", valor: 20, mes: "Julho" },
  ];
  const duplicatas = [{ data: "01/jul", descricao: "NETFLIX", valor: 40, mes: "Julho" }];
  const insert = jest.fn();

  async function responder(texto) {
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    await handleWebChat({ body: { texto } }, res);
    expect(res.status).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0].texto;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    insert.mockResolvedValue({ error: null });
    supabase.from.mockReturnValue({ insert });
    obterEstado.mockImplementation(async (_, tipo) => (tipo === "extrato" ? { novas, duplicatas } : null));
  });

  test("sim grava as novas", async () => {
    expect(await responder("✅ Sim")).toContain("2 gastos adicionados");
    expect(insert.mock.calls[0][0].map(g => g.descricao)).toEqual(["MERCADO", "UBER"]);
  });

  test("agosto só troca o mês e pergunta de novo", async () => {
    expect(await responder("agosto")).toContain("Mês alterado para Agosto");
    expect(insert).not.toHaveBeenCalled();
    expect(salvarEstado.mock.calls[0][2].novas.every(t => t.mes === "Agosto")).toBe(true);
  });

  test("números escolhem, inclusive a duplicata", async () => {
    await responder("1 e 3");
    expect(insert.mock.calls[0][0].map(g => g.descricao)).toEqual(["MERCADO", "NETFLIX"]);
  });

  test("não, espera cancela sem gravar", async () => {
    expect(await responder("não, espera")).toContain("cancelada");
    expect(insert).not.toHaveBeenCalled();
    expect(deletarEstado).toHaveBeenCalledWith(expect.anything(), "extrato");
  });

  test.each(["tarefas de hoje", "9"])("%s mantém o extrato esperando", async texto => {
    expect(await responder(texto)).toContain("Não entendi");
    expect(insert).not.toHaveBeenCalled();
    expect(deletarEstado).not.toHaveBeenCalled();
    expect(extrairDados).not.toHaveBeenCalled();
  });
});
