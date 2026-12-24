// Lembrete que não sai é invisível: ninguém percebe até esquecer o compromisso.
// Cada teste aqui corresponde a uma falha que aconteceu ou estava armada.

process.env.EVOLUTION_API_URL = "http://evolution.teste";
process.env.NUMERO_AUTORIZADO = "550000@s.whatsapp.net";

jest.mock("../services/supabase", () => ({ supabase: { from: jest.fn() } }));
jest.mock("../services/push", () => ({ enviarPush: jest.fn() }));
jest.mock("../services/evolution", () => ({ enviarMensagem: jest.fn() }));
jest.mock("../services/categorias", () => ({ getEmoji: jest.fn(async () => "📌") }));
jest.mock("../services/cron-logs", () => ({ executarComLog: jest.fn(async (_, fn) => fn()) }));

const { supabase } = require("../services/supabase");
const { enviarPush } = require("../services/push");
const { enviarMensagem } = require("../services/evolution");
const { calcularLembretes, juntarChave } = require("../services/lembretes");
const { invalidarCacheTarefas, buscarTarefasVencidas } = require("../services/tarefas");
const { resolverData } = require("../utils/date");
const { verificarLembretes, avisarEventosProximos, recuperarAvisosPerdidos, lembrarGastos } = require("../cron/jobs");

// 22/12/2026 é uma terça-feira
const as = (h, m = 0) => new Date(2026, 11, 22, h, m);
const tarefa = extra => ({
  linha: 1, descricao: "DENTISTA", data: "22/dez", hora: "14:00", recorrente: "Não", status: "Pendente",
  lembreteEnviado: "Não", categoria: "Saúde", diasLembrete: "", horaLembrete: "", dataConclusao: "", ...extra,
});
const tipos = (t, agr) => calcularLembretes([t], agr).map(l => l.tipo);

let updates;
function mockTabelas(tabelas) {
  updates = [];
  supabase.from.mockImplementation(nome => {
    const q = { then: (ok, erro) => Promise.resolve({ data: tabelas[nome] || [], error: null }).then(ok, erro) };
    for (const m of ["select", "order", "eq", "in", "gte", "lt", "limit"]) q[m] = jest.fn(() => q);
    q.update = jest.fn(v => { updates.push(v); return q; });
    return q;
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  enviarPush.mockResolvedValue();
  enviarMensagem.mockResolvedValue();
  invalidarCacheTarefas();
  // 14:00 em Campo Grande (UTC-4)
  jest.useFakeTimers({ now: new Date("2026-12-22T18:00:00Z"), doNotFake: ["nextTick", "setImmediate"] });
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe("calcularLembretes", () => {
  test("avisa 1h antes, e não antes disso", () => {
    expect(tipos(tarefa(), as(12, 55))).toEqual([]);
    expect(tipos(tarefa(), as(13, 0))).toEqual(["unica"]);
  });

  test("horário fora do quarto de hora também avisa", () => {
    expect(tipos(tarefa({ hora: "14:10" }), as(13, 10))).toEqual(["unica"]);
    expect(tipos(tarefa({ hora: "14:12" }), as(13, 15))).toEqual(["unica"]);
  });

  test("tarefa criada em cima da hora avisa", () => {
    expect(tipos(tarefa(), as(13, 45))).toEqual(["unica"]);
  });

  test("não ressuscita aviso antigo", () => {
    expect(tipos(tarefa(), as(14, 35))).toEqual([]);
  });

  test("não repete, mas remarcar reativa", () => {
    const enviada = tarefa({ lembreteEnviado: "unica:22/dez 14:00" });
    expect(tipos(enviada, as(13, 5))).toEqual([]);
    expect(tipos({ ...enviada, hora: "18:00" }, as(17, 0))).toEqual(["unica"]);
  });

  test("tarefa logo após a meia-noite avisa na véspera", () => {
    expect(tipos(tarefa({ data: "23/dez", hora: "00:30" }), as(23, 30))).toEqual(["unica"]);
    expect(tipos(tarefa({ data: "22/dez", hora: "00:30" }), as(23, 30))).toEqual([]);
  });

  test("recorrente avisa na hora, uma vez por dia, e para se concluída hoje", () => {
    const r = tarefa({ recorrente: "terça,quinta", data: "backlog" });
    expect(tipos(r, as(13, 0))).toEqual([]);
    expect(tipos(r, as(14, 0))).toEqual(["recorrente"]);
    expect(tipos({ ...r, lembreteEnviado: "rec:22/dez 14:00" }, as(14, 5))).toEqual([]);
    expect(tipos({ ...r, lembreteEnviado: "rec:17/dez 14:00" }, as(14, 0))).toEqual(["recorrente"]);
    expect(tipos({ ...r, dataConclusao: "22/dez" }, as(14, 0))).toEqual([]);
    expect(tipos({ ...r, recorrente: "quarta" }, as(14, 0))).toEqual([]);
  });

  test("lembrete programado e recorrente convivem na mesma tarefa", () => {
    const t = tarefa({ recorrente: "terça", diasLembrete: "terça", horaLembrete: "14:00" });
    expect(tipos(t, as(14, 0))).toEqual(["recorrente", "programado"]);
    const marcada = juntarChave(juntarChave("Não", "rec:22/dez 14:00"), "prog:22/dez 14:00");
    expect(tipos({ ...t, lembreteEnviado: marcada }, as(14, 5))).toEqual([]);
  });

  test("concluída, backlog e hora inválida não avisam", () => {
    expect(tipos(tarefa({ status: "Concluída" }), as(13))).toEqual([]);
    expect(tipos(tarefa({ data: "backlog" }), as(13))).toEqual([]);
    expect(tipos(tarefa({ hora: "tarde" }), as(13))).toEqual([]);
  });
});

describe("virada do ano", () => {
  test("resolverData usa o ano mais próximo", () => {
    expect(resolverData("05/jan", as(12)).getFullYear()).toBe(2027);
    expect(resolverData("28/dez", new Date(2027, 0, 3)).getFullYear()).toBe(2026);
    expect(resolverData("backlog", as(12))).toBeNull();
  });

  test("05/jan não aparece como vencida em dezembro; 20/dez aparece", async () => {
    mockTabelas({ tarefas: [
      { id: 1, descricao: "A", data: "05/jan" }, { id: 2, descricao: "B", data: "20/dez" }, { id: 3, descricao: "C", data: "22/dez" },
    ] });
    expect((await buscarTarefasVencidas()).map(t => t.descricao)).toEqual(["B"]);
  });
});

describe("envio", () => {
  const linhas = [
    { id: 1, descricao: "DENTISTA", data: "22/dez", hora: "15:00" },
    { id: 2, descricao: "BANCO", data: "22/dez", hora: "14:40" },
  ];

  test("WhatsApp fora do ar não impede o push", async () => {
    enviarMensagem.mockRejectedValue(new Error("Request failed with status code 404"));
    mockTabelas({ tarefas: linhas });
    await verificarLembretes();
    expect(enviarPush.mock.calls).toEqual([["⏰ DENTISTA", "Daqui 1h, às 15:00"], ["⏰ BANCO", "Daqui 40 min, às 14:40"]]);
    expect(updates).toEqual([{ lembrete_enviado: "unica:22/dez 15:00" }, { lembrete_enviado: "unica:22/dez 14:40" }]);
  });

  test("push que falha não é marcado como enviado, não trava os outros e vira erro no log", async () => {
    enviarPush.mockRejectedValueOnce(new Error("OneSignal 500"));
    mockTabelas({ tarefas: linhas });
    await expect(verificarLembretes()).rejects.toThrow("1 de 2");
    expect(updates).toEqual([{ lembrete_enviado: "unica:22/dez 14:40" }]);
  });

  test("prova é avisada com antecedência", async () => {
    mockTabelas({ faculdade_eventos: [
      { tipo: "prova", titulo: "P2", disciplina: "Cálculo", data: "2026-12-23", hora: "19:00:00" },
      { tipo: "atividade", titulo: "L3", disciplina: null, data: "2026-12-29", hora: null },
    ] });
    await avisarEventosProximos();
    expect(enviarPush).toHaveBeenCalledWith("🎓 Provas e trabalhos chegando", "📝 Amanhã: P2 — Cálculo às 19:00\n📋 Em 7 dias: L3");
  });
});

describe("lembrarGastos", () => {
  test("sem gasto no dia, pergunta; ganho não conta como gasto", async () => {
    mockTabelas({ gastos: [{ valor: 100, natureza: "ganho" }] });
    await lembrarGastos();
    expect(enviarPush.mock.calls[0][0]).toContain("Gastou algo hoje?");
  });

  test("com gastos no dia, mostra quantos e quanto", async () => {
    mockTabelas({ gastos: [{ valor: 30, natureza: "gasto" }, { valor: "1200.5", natureza: null }] });
    await lembrarGastos();
    expect(enviarPush).toHaveBeenCalledWith(expect.stringContaining("Faltou"), expect.stringContaining("2 gastos, R$ 1.230,50"));
  });

  test("banco fora do ar não impede o lembrete", async () => {
    const q = { select: () => q, eq: () => q, then: ok => Promise.resolve({ data: null, error: { message: "x" } }).then(ok) };
    supabase.from.mockReturnValue(q);
    await lembrarGastos();
    expect(enviarPush).toHaveBeenCalledTimes(1);
  });
});

describe("recuperarAvisosPerdidos", () => {
  test("manda o resumo perdido há menos de 6h, e só se não saiu", async () => {
    mockTabelas({});
    await recuperarAvisosPerdidos({ hora_lembrete: "09" });
    expect(enviarPush).toHaveBeenCalledTimes(1);

    enviarPush.mockClear();
    mockTabelas({ cron_logs: [{ id: 1 }] });
    await recuperarAvisosPerdidos({ hora_lembrete: "09" });
    await recuperarAvisosPerdidos({ hora_lembrete: "06" });
    expect(enviarPush).not.toHaveBeenCalled();
  });
});
