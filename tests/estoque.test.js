// Testes de processarContagemEstoque — atualização em massa do estoque.
// Erro silencioso aqui pode sobrescrever quantidades erradas sem aviso.

jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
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
const { processarContagemEstoque } = require("../handlers/estoque");

function configurarMockSupabase(produtos) {
  supabase.rpc.mockResolvedValue({ data: [], error: null });
  supabase.from.mockReturnValue({
    select: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({ data: produtos, error: null }) }),
  });
}

const itensGravados = () => supabase.rpc.mock.calls[0][1].p_itens;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("processarContagemEstoque", () => {
  test("atualiza produto encontrado por nome exato e registra movimentação", async () => {
    const produtos = [{ id: "uuid-1", nome: "Morango", unidade: "kg", estoque_atual: 3 }];
    configurarMockSupabase(produtos);

    const itens = [{ nome: "Morango", quantidade: 5, unidade: "kg" }];
    const msg = await processarContagemEstoque(itens);

    expect(msg).toContain("Morango");
    expect(msg).toContain("1 produto");
    expect(supabase.rpc).toHaveBeenCalledWith("psh_registrar_movimentacoes", expect.anything());
    expect(itensGravados()).toEqual([{ produto_id: "uuid-1", tipo: "contagem", quantidade: 5, local: "freezer" }]);
  });

  test("informa produto não encontrado sem atualizar o banco", async () => {
    const produtos = [{ id: "uuid-1", nome: "Morango", unidade: "kg", estoque_atual: 3 }];
    configurarMockSupabase(produtos);

    const itens = [{ nome: "ProdutoInexistente", quantidade: 5, unidade: "kg" }];
    const msg = await processarContagemEstoque(itens);

    expect(msg).toContain("ProdutoInexistente");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  test("não atualiza quando quantidade é igual ao estoque atual", async () => {
    const produtos = [{ id: "uuid-1", nome: "Morango", unidade: "kg", estoque_atual: 5 }];
    configurarMockSupabase(produtos);

    const itens = [{ nome: "Morango", quantidade: 5, unidade: "kg" }];
    const msg = await processarContagemEstoque(itens);

    expect(msg).toContain("sem alterações");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  test("encontra produto via normalização de acentos", async () => {
    // "Açaí" no banco, "acai" na mensagem — normalizarNome resolve
    const produtos = [{ id: "uuid-2", nome: "Açaí", unidade: "kg", estoque_atual: 2 }];
    configurarMockSupabase(produtos);

    const itens = [{ nome: "acai", quantidade: 4, unidade: "kg" }];
    const msg = await processarContagemEstoque(itens);

    expect(msg).toContain("Açaí");
    expect(itensGravados()[0].quantidade).toBe(4);
  });

  test("retorna aviso quando nenhum produto está cadastrado", async () => {
    configurarMockSupabase(null); // simula banco vazio

    const itens = [{ nome: "Morango", quantidade: 5, unidade: "kg" }];
    const msg = await processarContagemEstoque(itens);

    expect(msg).toContain("Nenhum produto cadastrado");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  test("avisa quando o banco recusa, sem dizer que atualizou", async () => {
    configurarMockSupabase([{ id: "uuid-1", nome: "Morango", unidade: "kg", estoque_atual: 3 }]);
    supabase.rpc.mockResolvedValue({ data: null, error: { message: "fora do ar" } });
    const msg = await processarContagemEstoque([{ nome: "Morango", quantidade: 5 }]);
    expect(msg).toMatch(/nada foi alterado/);
    expect(msg).not.toMatch(/atualizado!/);
  });
});
