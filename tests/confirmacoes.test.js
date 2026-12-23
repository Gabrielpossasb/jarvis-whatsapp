// Sim/não dos fluxos do chat: na dúvida, nada pode ser gravado.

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
jest.mock("../handlers/psh", () => ({
  detectarComandoPSH: jest.fn(), processarComandoPSH: jest.fn(), confirmarVendaPSH: jest.fn(),
}));

const { supabase } = require("../services/supabase");
const { obterEstado, deletarEstado } = require("../services/pending-states");
const { extrairDados } = require("../services/openai");
const { adicionarTarefa } = require("../services/tarefas");
const { confirmarVendaPSH } = require("../handlers/psh");
const { handleWebChat } = require("../handlers/webhook");
const { lerSimNao } = require("../utils/confirmacao");

test.each(["sim", "✅ Sim", "s", "Sim.", "pode", "pode sim", "isso mesmo", "tá certo", "beleza", "confirmar", "➕ Adicionar", "sim, foi pro João", "yes"])(
  "%s é sim", t => expect(lerSimNao(t)).toBe("sim"));

test.each(["não", "❌ Não", "n", "no", "não, espera", "cancelar", "não, eram 3 de amora e 2 de coco", "acho que não"])(
  "%s é não", t => expect(lerSimNao(t)).toBe("nao"));

test.each(["tarefas de hoje", "gastei 50 no mercado", "no mercado gastei 50", "espera", "sim, mas eram 3", "vendi 2 amoras", "adicionar comprar leite", "quais tarefas ainda não fiz?", "", "👍"])(
  "%s não decide nada", t => expect(lerSimNao(t)).toBeNull());

const evento = { disciplina: "Cálculo", titulo: "P1", tipo: "prova", data: "2027-03-10", hora: null };
const FLUXOS = {
  tarefa: { dados: { descricao: "COMPRAR LEITE" }, dataRegistro: "02/jan" },
  evento_faculdade_lote: { eventos: [evento] },
  venda_psh: { itens: [], cliente: null },
  plano_faculdade: { eventos: [{ ...evento, duplicadoDe: "ev1" }], formula: null, aulas: [] },
  aula_faculdade: { aulas: [{ disciplina: "Cálculo" }] },
};

describe.each(Object.keys(FLUXOS))("confirmação de %s", tipo => {
  const insert = jest.fn(), update = jest.fn();
  const gravou = () => [insert, update, adicionarTarefa, confirmarVendaPSH].reduce((n, f) => n + f.mock.calls.length, 0);

  async function responder(texto) {
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    await handleWebChat({ body: { texto } }, res);
    expect(res.status).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0].texto;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    insert.mockResolvedValue({ error: null });
    update.mockReturnValue({ eq: jest.fn().mockResolvedValue({ error: null }) });
    supabase.from.mockReturnValue({ insert, update });
    confirmarVendaPSH.mockResolvedValue("✅ Venda registrada!");
    extrairDados.mockResolvedValue({ classificacao: "nao_entendi", entendimento: "x" });
    obterEstado.mockImplementation(async (_, t) => (t === tipo ? FLUXOS[tipo] : null));
  });

  test("sim grava uma vez", async () => {
    await responder("✅ Sim");
    expect(gravou()).toBe(1);
    expect(deletarEstado).toHaveBeenCalledWith(expect.anything(), tipo);
  });

  test("não, espera cancela sem gravar", async () => {
    expect(await responder("não, espera")).toContain("Cancelado");
    expect(gravou()).toBe(0);
  });

  test("outro assunto não grava, avisa e segue a conversa", async () => {
    expect(await responder("tarefas de hoje")).toContain("que esperava");
    expect(gravou()).toBe(0);
    expect(extrairDados).toHaveBeenCalledWith("tarefas de hoje");
  });

  if (tipo === "plano_faculdade") {
    test("substituir atualiza o que já existe e não duplica", async () => {
      await responder("🔁 Substituir");
      expect(update).toHaveBeenCalledTimes(1);
      expect(insert).not.toHaveBeenCalled();
    });
    test("não substituir cancela", async () => {
      expect(await responder("não substitui")).toContain("Cancelado");
      expect(gravou()).toBe(0);
    });
  }
});
