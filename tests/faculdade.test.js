// Testes do vínculo evento ↔ matéria. Um evento gravado sem disciplina fica
// órfão de um jeito silencioso: some da média, do detalhe da disciplina e do
// card da aula na semana, mas continua aparecendo na lista geral — dá a
// impressão de que está cadastrado quando não serve pra nada.

jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("../services/pending-states", () => ({
  obterEstado: jest.fn(), salvarEstado: jest.fn(), deletarEstado: jest.fn(),
}));
jest.mock("../services/openai", () => ({
  extrairEventoFaculdadeIA: jest.fn(), extrairPlanoFaculdadeIA: jest.fn(),
}));
jest.mock("../utils/similarity", () => ({ encontrarSimilar: jest.fn() }));
jest.mock("../utils/coresFaculdade", () => ({ corParaDisciplina: () => "#7c3aed" }));

const { supabase } = require("../services/supabase");
const { salvarEstado } = require("../services/pending-states");
const {
  processarEventoFaculdadeUnico, processarPlanoFaculdade, datasNoIntervalo,
} = require("../handlers/faculdade");

const DISCIPLINAS = ["Banco de Dados", "Introdução a Sistemas Operacionais"];

let inseridos;

beforeEach(() => {
  jest.clearAllMocks();
  inseridos = [];
  supabase.from.mockImplementation(tabela => {
    if (tabela === "faculdade_aulas") {
      const q = {
        select: jest.fn(() => q),
        eq: jest.fn(() => q),
        then: resolve => resolve({ data: DISCIPLINAS.map(d => ({ disciplina: d })), error: null }),
      };
      return q;
    }
    return {
      insert: jest.fn(row => { inseridos.push(row); return Promise.resolve({ error: null }); }),
    };
  });
});

describe("evento único sem disciplina", () => {
  test("prova sem matéria pergunta em vez de gravar solta", async () => {
    const r = await processarEventoFaculdadeUnico(
      { tipo: "prova", disciplina: null, titulo: "P1", data: "2026-09-16" },
      "jid", "prova P1 dia 16/09");

    expect(inseridos).toHaveLength(0);
    expect(r.texto).toMatch(/qual matéria/i);
    // Sem salvar o esclarecimento, a resposta do usuário ("Banco de Dados")
    // chegaria sem o contexto da prova e viraria mensagem solta.
    expect(salvarEstado).toHaveBeenCalledWith("jid", "esclarecimento",
      expect.objectContaining({ tipoOrigem: "evento_faculdade", textoOriginal: "prova P1 dia 16/09" }));
    // Os botões são o caminho rápido no chat web
    expect(r.opcoes.botoes).toEqual(expect.arrayContaining(DISCIPLINAS));
  });

  test("aviso sem matéria grava normalmente", async () => {
    // Nem todo evento é de uma matéria — "recesso na semana que vem" não tem
    // disciplina e não pode ficar travado numa pergunta sem resposta boa.
    const r = await processarEventoFaculdadeUnico(
      { tipo: "aviso", disciplina: null, titulo: "Recesso", data: "2026-09-20" },
      "jid", "recesso dia 20");

    expect(inseridos).toHaveLength(1);
    expect(salvarEstado).not.toHaveBeenCalled();
    expect(r.texto).toMatch(/registrado/i);
  });

  test("no reprocessamento não pergunta de novo", async () => {
    // Se a segunda passada também perguntasse, uma matéria que a IA não
    // reconhece deixaria o usuário num laço de perguntas.
    const r = await processarEventoFaculdadeUnico(
      { tipo: "prova", disciplina: null, titulo: "P1", data: "2026-09-16" },
      "jid", "prova P1 (não sei)", { podePerguntar: false });

    expect(inseridos).toHaveLength(1);
    expect(salvarEstado).not.toHaveBeenCalled();
    expect(r.texto).toMatch(/registrado/i);
  });

  test("prova COM matéria grava direto", async () => {
    await processarEventoFaculdadeUnico(
      { tipo: "prova", disciplina: "Banco de Dados", titulo: "P1", data: "2026-09-16" },
      "jid", "prova de bd dia 16/09");

    expect(inseridos).toHaveLength(1);
    expect(inseridos[0].disciplina).toBe("Banco de Dados");
    expect(salvarEstado).not.toHaveBeenCalled();
  });
});

describe("plano de ensino (foto/PDF)", () => {
  // O caso real que gerou 8 provas órfãs: plano de ensino com a disciplina só
  // no cabeçalho e a tabela trazendo "P1", "P2", "PO" sem repetir a matéria.
  test("disciplina do cabeçalho vale para os eventos sem matéria", async () => {
    const r = await processarPlanoFaculdade({
      disciplina_documento: "Banco de Dados",
      eventos: [
        { tipo: "prova", disciplina: null, titulo: "P1", data: "2026-09-16" },
        { tipo: "prova", disciplina: null, titulo: "P2", data: "2026-10-16" },
      ],
      formula: null, aulas: [],
    }, "jid");

    const { eventos } = salvarEstado.mock.calls[0][2];
    expect(eventos.map(e => e.disciplina)).toEqual(["Banco de Dados", "Banco de Dados"]);
    expect(r.texto).not.toMatch(/sem matéria/);
  });

  test("sem cabeçalho, herda a única disciplina que aparece no plano", async () => {
    await processarPlanoFaculdade({
      disciplina_documento: null,
      eventos: [
        { tipo: "prova", disciplina: "Banco de Dados", titulo: "P1", data: "2026-09-16" },
        { tipo: "prova", disciplina: null, titulo: "P2", data: "2026-10-16" },
      ],
      formula: null, aulas: [],
    }, "jid");

    const { eventos } = salvarEstado.mock.calls[0][2];
    expect(eventos[1].disciplina).toBe("Banco de Dados");
  });

  test("com duas disciplinas no plano não chuta nenhuma", async () => {
    // Adivinhar aqui seria pior que deixar vazio: penduraria a prova na
    // matéria errada e contaminaria a média dela.
    const r = await processarPlanoFaculdade({
      disciplina_documento: null,
      eventos: [
        { tipo: "prova", disciplina: "Banco de Dados", titulo: "P1", data: "2026-09-16" },
        { tipo: "prova", disciplina: "Introdução a Sistemas Operacionais", titulo: "P1", data: "2026-09-18" },
        { tipo: "prova", disciplina: null, titulo: "P2", data: "2026-10-16" },
      ],
      formula: null, aulas: [],
    }, "jid");

    const { eventos } = salvarEstado.mock.calls[0][2];
    expect(eventos[2].disciplina).toBeNull();
    // ...mas avisa antes de gravar, senão o usuário confirma sem perceber
    expect(r.texto).toMatch(/sem matéria/);
  });
});

describe("datasNoIntervalo", () => {
  test("enumera só o dia da semana pedido", () => {
    // 2026-09-01 é uma terça; terças até 22/09
    expect(datasNoIntervalo("2026-09-01", "2026-09-22", 2))
      .toEqual(["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22"]);
  });
});
