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
// calcularSimilaridade real: é ela que decide se dois eventos são o mesmo, e
// testar isso contra um stub não provaria nada.
jest.mock("../utils/similarity", () => ({
  ...jest.requireActual("../utils/similarity"),
  encontrarSimilar: jest.fn(),
}));
jest.mock("../utils/coresFaculdade", () => ({ corParaDisciplina: () => "#7c3aed" }));

const { supabase } = require("../services/supabase");
const { salvarEstado } = require("../services/pending-states");
const {
  processarEventoFaculdadeUnico, processarPlanoFaculdade, datasNoIntervalo, ehMesmoEvento,
} = require("../handlers/faculdade");

const DISCIPLINAS = ["Banco de Dados", "Introdução a Sistemas Operacionais"];

let inseridos;
let eventosNoBanco; // o que buscarEventosDaDisciplina enxerga

beforeEach(() => {
  jest.clearAllMocks();
  inseridos = [];
  eventosNoBanco = [];
  supabase.from.mockImplementation(tabela => {
    if (tabela === "faculdade_aulas") {
      const q = {
        select: jest.fn(() => q),
        eq: jest.fn(() => q),
        then: resolve => resolve({ data: DISCIPLINAS.map(d => ({ disciplina: d })), error: null }),
      };
      return q;
    }
    const q = {
      insert: jest.fn(row => { inseridos.push(row); return Promise.resolve({ error: null }); }),
      select: jest.fn(() => q),
      eq: jest.fn((coluna, valor) => ({
        then: resolve => resolve({ data: eventosNoBanco.filter(e => e[coluna] === valor), error: null }),
      })),
    };
    return q;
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

describe("detecção de evento repetido", () => {
  // Reenviar a mesma foto foi o que gerou os pares P3/PO idênticos no banco.
  const bd = t => ({ disciplina: "Banco de Dados", tipo: "prova", titulo: t, data: "2026-09-16" });

  test("título igual conta como o mesmo evento", () => {
    expect(ehMesmoEvento(bd("P1"), bd("P1"))).toBe(true);
  });

  test("a IA reescrevendo o título ainda casa", () => {
    // Mesma prova extraída duas vezes da mesma foto, com rótulos diferentes
    expect(ehMesmoEvento(
      { ...bd("P1"), data: "2026-10-01" },
      { ...bd("P1 - PROVA 1"), data: "2026-10-01" },
    )).toBe(true);
  });

  test("P1 e P2 em datas diferentes NÃO são o mesmo evento", () => {
    // O risco real do fuzzy: rótulos curtos e parecidos. Se casassem, a P2
    // sobrescreveria a P1 — e a nota da P1 iria junto.
    expect(ehMesmoEvento(
      { ...bd("P1"), data: "2026-09-16" },
      { ...bd("P2"), data: "2026-10-16" },
    )).toBe(false);
  });

  test("mesma data e mesmo tipo casa mesmo com título diferente", () => {
    expect(ehMesmoEvento(bd("Prova 1"), bd("Avaliação escrita"))).toBe(true);
  });

  test("tipos diferentes no mesmo dia não casam", () => {
    // Entregar um trabalho no dia da prova é comum e são eventos distintos
    expect(ehMesmoEvento(bd("Prova 1"), { ...bd("Entrega"), tipo: "atividade" })).toBe(false);
  });

  test("em lote, mesma data+tipo NÃO basta", () => {
    // No lote a escolha "substituir" vale pra todos de uma vez: casar L1 com L2
    // só porque vencem no mesmo dia apagaria a L1 sem ninguém ver.
    const l1 = { disciplina: "Banco de Dados", tipo: "atividade", titulo: "L1 - Modelagem", data: "2026-09-16" };
    const l2 = { disciplina: "Banco de Dados", tipo: "atividade", titulo: "L2 - Normalização", data: "2026-09-16" };
    expect(ehMesmoEvento(l1, l2)).toBe(true);                    // avulso: pergunta
    expect(ehMesmoEvento(l1, l2, { soTitulo: true })).toBe(false); // lote: não toca
  });

  test("pergunta em vez de gravar cópia", async () => {
    eventosNoBanco = [
      { id: "ev1", disciplina: "Banco de Dados", tipo: "prova", titulo: "P1", data: "2026-09-16", nota: 7.5 },
    ];

    const r = await processarEventoFaculdadeUnico(
      { tipo: "prova", disciplina: "Banco de Dados", titulo: "P1", data: "2026-09-16" },
      "jid", "prova P1 de bd dia 16/09");

    expect(inseridos).toHaveLength(0);
    expect(r.texto).toMatch(/já existe/i);
    expect(r.opcoes.botoes).toEqual(["🔁 Substituir", "➕ Adicionar", "❌ Cancelar"]);
    expect(salvarEstado).toHaveBeenCalledWith("jid", "evento_duplicado",
      expect.objectContaining({ existente: expect.objectContaining({ id: "ev1" }) }));
  });

  test("evento realmente novo grava sem perguntar", async () => {
    eventosNoBanco = [
      { id: "ev1", disciplina: "Banco de Dados", tipo: "prova", titulo: "P1", data: "2026-09-16", nota: null },
    ];

    await processarEventoFaculdadeUnico(
      { tipo: "prova", disciplina: "Banco de Dados", titulo: "P2", data: "2026-10-20" },
      "jid", "prova P2 de bd dia 20/10");

    expect(inseridos).toHaveLength(1);
    expect(salvarEstado).not.toHaveBeenCalled();
  });

  test("no plano, marca os repetidos e oferece substituir", async () => {
    eventosNoBanco = [
      { id: "ev1", disciplina: "Banco de Dados", tipo: "prova", titulo: "P1 - PROVA 1", data: "2026-09-16", nota: 8 },
    ];

    const r = await processarPlanoFaculdade({
      disciplina_documento: "Banco de Dados",
      eventos: [
        { tipo: "prova", disciplina: null, titulo: "P1", data: "2026-09-16" },
        { tipo: "prova", disciplina: null, titulo: "P2", data: "2026-10-16" },
      ],
      formula: null, aulas: [],
    }, "jid");

    const { eventos } = salvarEstado.mock.calls[0][2];
    expect(eventos[0].duplicadoDe).toBe("ev1");
    expect(eventos[1].duplicadoDe).toBeUndefined();
    expect(r.texto).toMatch(/1 de 2 já estão cadastrados/);
    expect(r.opcoes.botoes).toContain("🔁 Substituir");
  });

  test("plano sem repetição mantém o sim/não de sempre", async () => {
    const r = await processarPlanoFaculdade({
      disciplina_documento: "Banco de Dados",
      eventos: [{ tipo: "prova", disciplina: null, titulo: "P1", data: "2026-09-16" }],
      formula: null, aulas: [],
    }, "jid");

    expect(r.opcoes.botoes).toEqual(["✅ Sim", "❌ Não"]);
  });
});

describe("datasNoIntervalo", () => {
  test("enumera só o dia da semana pedido", () => {
    // 2026-09-01 é uma terça; terças até 22/09
    expect(datasNoIntervalo("2026-09-01", "2026-09-22", 2))
      .toEqual(["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-22"]);
  });
});
