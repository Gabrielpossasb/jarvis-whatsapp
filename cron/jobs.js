// ─────────────────────────────────────────────
//  cron/jobs.js — Todos os cron jobs do JARVIS
// ─────────────────────────────────────────────

const cron = require("node-cron");
const { getEmoji } = require("../services/categorias");
const {
  buscarTarefasDoDia, buscarTodasTarefas,
  marcarLembreteEnviado, buscarTarefasVencidas, buscarTarefasEsquecidas,
} = require("../services/tarefas");
const { agora, formatarData } = require("../utils/date");
const { calcularLembretes, juntarChave } = require("../services/lembretes");
const { notificar } = require("../services/notificar");
const { executarComLog } = require("../services/cron-logs");
const { limparEstadosAntigos } = require("../services/pending-states");
const { limparRegistroAntigo } = require("../services/registro");

const DIAS_NOME_PT = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MAX_LINHAS_PUSH = 8;

function paraISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function limitarLinhas(linhas) {
  if (linhas.length <= MAX_LINHAS_PUSH) return linhas.join("\n");
  return [...linhas.slice(0, MAX_LINHAS_PUSH), `+ ${linhas.length - MAX_LINHAS_PUSH} no app`].join("\n");
}

// Uma falha no meio da lista não pode impedir os avisos seguintes, mas precisa
// aparecer em cron_logs no fim.
async function paraCada(itens, fn) {
  const erros = [];
  for (const item of itens) {
    try { await fn(item); } catch (err) { erros.push(err.message); }
  }
  if (erros.length > 0) throw new Error(`${erros.length} de ${itens.length} aviso(s) falharam: ${erros[0]}`);
}

const TIPO_EMOJI_FAC = { prova: "📝", atividade: "📋", ead: "💻", aviso: "📢" };

// ── Resumo diário matinal ─────────────────────────────────────────
async function enviarResumoDiario() {
  const agr = agora();
  const dataHoje = formatarData(agr);
  const isoHoje = `${agr.getFullYear()}-${String(agr.getMonth() + 1).padStart(2, "0")}-${String(agr.getDate()).padStart(2, "0")}`;
  const nomeDia = DIAS_NOME_PT[agr.getDay()];

  const tarefas = await buscarTarefasDoDia(dataHoje);

  const { supabase } = require("../services/supabase");

  // Aulas de hoje (do banco, dinâmico)
  let aulasHoje = [];
  try {
    const { data } = await supabase
      .from("faculdade_aulas")
      .select("disciplina, inicio, fim")
      .eq("dia", agr.getDay())
      .eq("ativo", true)
      .order("inicio");
    aulasHoje = data || [];
  } catch (_) { /* tabela ainda não criada */ }

  // Eventos acadêmicos de hoje
  let eventos = [];
  try {
    const { data } = await supabase
      .from("faculdade_eventos")
      .select("*")
      .eq("data", isoHoje)
      .eq("concluido", false)
      .order("hora", { ascending: true, nullsFirst: false });
    eventos = data || [];
  } catch (_) { /* tabela ainda não criada */ }

  const temAulas = aulasHoje.length > 0;
  const temTarefas = tarefas.length > 0;
  const eventosAcad = eventos.filter(e => e.tipo !== "ead");
  const temEventos = eventosAcad.length > 0;

  if (!temAulas && !temTarefas && !temEventos) {
    await notificar({
      titulo: "🌅 Bom dia, Gabriel!",
      corpo: "Dia livre! 🎉",
      whatsapp: `🌅 *Bom dia, Gabriel!*\n${nomeDia}, ${dataHoje}\n\nDia livre — sem aulas nem tarefas! 🎉`,
    });
    return;
  }

  let msg = `🌅 *Bom dia, Gabriel!*\n*${nomeDia}, ${dataHoje}*\n`;

  // Aulas do dia
  if (temAulas) {
    msg += `\n📚 *Aulas de hoje:*\n`;
    for (const a of aulasHoje) {
      const isEAD = eventos.some(e =>
        e.tipo === "ead" && (!e.disciplina || e.disciplina === a.disciplina)
      );
      msg += `🎓 ${a.inicio}–${a.fim} — ${a.disciplina}${isEAD ? " 💻 _(EAD)_" : ""}\n`;
    }
  }

  // Provas / atividades / avisos do dia
  if (temEventos) {
    msg += `\n⚠️ *Compromissos acadêmicos:*\n`;
    for (const e of eventosAcad) {
      const emoji = TIPO_EMOJI_FAC[e.tipo] || "📅";
      const hora = e.hora ? ` às ${e.hora.slice(0, 5)}` : "";
      const disc = e.disciplina ? ` — ${e.disciplina}` : "";
      msg += `${emoji} *${e.titulo}*${disc}${hora}\n`;
    }
  }

  // Tarefas do dia agrupadas por categoria
  if (temTarefas) {
    const porCategoria = {};
    for (const t of tarefas) {
      const cat = t.categoria || "Outros";
      if (!porCategoria[cat]) porCategoria[cat] = [];
      porCategoria[cat].push(t);
    }
    msg += `\n✅ *Tarefas de hoje:*\n`;
    for (const [categoria, itens] of Object.entries(porCategoria)) {
      const emoji = await getEmoji(categoria);
      msg += `\n${emoji} *${categoria}*\n`;
      const semHorario = itens.filter(t => !t.hora);
      const comHorario = itens.filter(t => t.hora).sort((a, b) => a.hora.localeCompare(b.hora));
      for (const t of semHorario) msg += `📌 ${t.descricao}\n`;
      for (const t of comHorario) msg += `⏰ ${t.hora} — ${t.descricao}\n`;
    }
  }

  msg += `\nBora! 💪`;

  const linhasPush = [
    ...eventosAcad.map(e => `${TIPO_EMOJI_FAC[e.tipo] || "📅"} ${e.titulo}${e.disciplina ? ` — ${e.disciplina}` : ""}${e.hora ? ` às ${e.hora.slice(0, 5)}` : ""}`),
    ...[...tarefas].sort((a, b) => (a.hora || "99").localeCompare(b.hora || "99")).map(t => `${t.hora ? `⏰ ${t.hora}` : "📌"} ${t.descricao}`),
    ...aulasHoje.map(a => `🎓 ${a.inicio} ${a.disciplina}`),
  ];
  await notificar({ titulo: "🌅 Bom dia, Gabriel!", corpo: limitarLinhas(linhasPush), whatsapp: msg });
}

// ── Lembretes a cada 5min ─────────────────────────────────────────
function textoFalta(falta, hora) {
  const min = Math.round(falta);
  if (min <= 0) return min === 0 ? `Agora, às ${hora}` : `Era às ${hora}`;
  return min === 60 ? `Daqui 1h, às ${hora}` : `Daqui ${min} min, às ${hora}`;
}

async function verificarLembretes() {
  const pendentes = calcularLembretes(await buscarTodasTarefas(), agora());

  await paraCada(pendentes, async ({ tarefa: t, tipo, chave, falta }) => {
    const emoji = await getEmoji(t.categoria);
    if (tipo === "programado") {
      const prazo = t.data && t.data !== "backlog" ? `Prazo: ${t.data}` : "Sem prazo definido";
      await notificar({
        titulo: `🔔 ${t.descricao}`,
        corpo: prazo,
        whatsapp: `🔔 *Lembrete programado!*\n${emoji} *${t.descricao}*\n📅 ${prazo}\n_Lembrete toda ${t.diasLembrete} às ${t.horaLembrete}_`,
      });
    } else {
      const quando = tipo === "recorrente" ? `Hoje às ${t.hora}` : textoFalta(falta, t.hora);
      await notificar({
        titulo: `⏰ ${t.descricao}`,
        corpo: quando,
        whatsapp: `⏰ *Lembrete!*\n${emoji} *${t.descricao}*\n${quando}`,
      });
    }
    // Só marca depois de enviar: se o push falhar, a próxima rodada tenta de novo.
    t.lembreteEnviado = juntarChave(t.lembreteEnviado, chave);
    await marcarLembreteEnviado(t.linha, t.lembreteEnviado);
  });
}

// ── Provas e trabalhos que estão chegando (18h) ───────────────────
const DIAS_AVISO_PROVA = [1, 3, 7];

async function avisarEventosProximos() {
  const { supabase } = require("../services/supabase");
  const agr = agora();
  const diasPorData = new Map(DIAS_AVISO_PROVA.map(n =>
    [paraISO(new Date(agr.getFullYear(), agr.getMonth(), agr.getDate() + n)), n]
  ));

  const { data, error } = await supabase
    .from("faculdade_eventos")
    .select("tipo, titulo, disciplina, data, hora")
    .in("data", [...diasPorData.keys()])
    .in("tipo", ["prova", "atividade"])
    .eq("concluido", false)
    .order("data");
  if (error) throw error;
  if (!data || data.length === 0) return;

  const linhas = data.map(e => {
    const n = diasPorData.get(e.data);
    const quando = n === 1 ? "Amanhã" : `Em ${n} dias`;
    return `${TIPO_EMOJI_FAC[e.tipo]} ${quando}: ${e.titulo}${e.disciplina ? ` — ${e.disciplina}` : ""}${e.hora ? ` às ${e.hora.slice(0, 5)}` : ""}`;
  });
  await notificar({
    titulo: "🎓 Provas e trabalhos chegando",
    corpo: limitarLinhas(linhas),
    whatsapp: `🎓 *Provas e trabalhos chegando:*\n\n${linhas.join("\n")}`,
  });
}

// ── Lembrete de anotar os gastos (21h) ────────────────────────────
// À noite, quando o dia já aconteceu. Mostra o que já foi anotado, porque é
// vendo o total que se percebe o que faltou.
const HORA_LEMBRETE_GASTOS = 21;

async function lembrarGastos() {
  const { supabase } = require("../services/supabase");
  const agr = agora();
  const { data, error } = await supabase
    .from("gastos").select("valor, natureza")
    .eq("data", formatarData(agr)).eq("ano", agr.getFullYear());
  // Sem conseguir consultar, o lembrete ainda vale: vai sem o total.
  if (error) console.error("Lembrete de gastos sem o total do dia:", error.message);

  const gastos = (data || []).filter(g => g.natureza !== "ganho");
  if (gastos.length === 0) {
    await notificar({ titulo: "💰 Gastou algo hoje?", corpo: "Toque e me conta. Ex: \"gastei 30 no posto\"" });
    return;
  }
  const total = gastos.reduce((s, g) => s + Number(g.valor || 0), 0)
    .toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  await notificar({
    titulo: "💰 Faltou anotar algum gasto?",
    corpo: `Hoje: ${gastos.length} ${gastos.length === 1 ? "gasto" : "gastos"}, R$ ${total}. Toque para completar.`,
  });
}

// ── Tarefas vencidas às 20h ───────────────────────────────────────
async function verificarTarefasVencidas() {
  const vencidas = await buscarTarefasVencidas();
  await paraCada(vencidas, async t => {
    const emoji = await getEmoji(t.categoria);
    const msg = [
      `⚠️ *Tarefa vencida!*`, ``,
      `${emoji} *${t.descricao}*`,
      `📅 Era para: ${t.data} | 🏷️ ${t.categoria}`,
      ``, `O que deseja?`,
      `✅ _"concluí ${t.descricao.toLowerCase()}"_`,
      `🗑️ _"excluir ${t.descricao.toLowerCase()}"_`,
    ].join("\n");
    await notificar({ titulo: "⚠️ Tarefa vencida", corpo: `${t.descricao} — era para ${t.data}`, whatsapp: msg });
  });
}

// ── Tarefas esquecidas toda segunda às 9h ─────────────────────────
async function verificarTarefasEsquecidas() {
  const esquecidas = await buscarTarefasEsquecidas();
  if (esquecidas.length === 0) return;

  const porCategoria = {};
  for (const t of esquecidas) {
    const cat = t.categoria || "Outros";
    if (!porCategoria[cat]) porCategoria[cat] = [];
    porCategoria[cat].push(t);
  }

  let msg = `🔔 *Tarefas aguardando há +7 dias:*\n`;
  for (const [cat, itens] of Object.entries(porCategoria)) {
    const emoji = await getEmoji(cat);
    msg += `\n${emoji} *${cat}*\n`;
    for (const t of itens) msg += `📌 ${t.descricao} _(desde ${t.dataCriacao})_\n`;
  }
  msg += `\n_"concluí [tarefa]" ou "excluir [tarefa]"_`;
  await notificar({
    titulo: `🔔 ${esquecidas.length} tarefa(s) parada(s) há mais de 7 dias`,
    corpo: limitarLinhas(esquecidas.map(t => `📌 ${t.descricao}`)),
    whatsapp: msg,
  });
}

// ── Concluir eventos de faculdade cuja data já passou (00:10) ────
// Prova que já aconteceu não é mais compromisso. Sem isso a aba Eventos
// acumulava o semestre inteiro numa lista só, misturando o que passou com o
// que vem. Só mexe em quem ainda está em aberto — reabrir manualmente um
// evento antigo volta a fechá-lo na madrugada seguinte, é esperado.
async function concluirEventosPassados() {
  const { supabase } = require("../services/supabase");
  const agr = agora();
  const isoHoje = `${agr.getFullYear()}-${String(agr.getMonth() + 1).padStart(2, "0")}-${String(agr.getDate()).padStart(2, "0")}`;

  const { data, error } = await supabase
    .from("faculdade_eventos")
    .update({ concluido: true })
    .lt("data", isoHoje)
    .eq("concluido", false)
    .select("id");

  if (error) throw error;
  console.log(`📚 ${(data || []).length} evento(s) de faculdade concluído(s) por data`);
}

// ── Limpar logs antigos toda madrugada às 00:05 ──────────────────
async function limparLogsAntigos() {
  const { supabase } = require("../services/supabase");
  const umMesAtras = new Date();
  umMesAtras.setDate(umMesAtras.getDate() - 30);

  const { error } = await supabase
    .from("cron_logs")
    .delete()
    .lt("iniciado_em", umMesAtras.toISOString());

  if (error) {
    throw error;
  }
  await limparRegistroAntigo();
}
const _tarefas = {};

function _reagendar(nome, expressao, fn, tz) {
  if (_tarefas[nome]) _tarefas[nome].stop();
  _tarefas[nome] = cron.schedule(expressao, fn, { timezone: tz });
}

function iniciarCronJobs(config = {}) {
  const hora = String(parseInt(config.hora_lembrete ?? "6", 10));
  const tz = config.timezone || "America/Campo_Grande";

  _reagendar("resumo-diario",     `0 ${hora} * * *`,  () => executarComLog("resumo-diario", enviarResumoDiario), tz);
  _reagendar("lembrete-gastos",   `0 ${HORA_LEMBRETE_GASTOS} * * *`, () => executarComLog("lembrete-gastos", lembrarGastos), tz);
  _reagendar("lembretes",         "*/5 * * * *",      () => executarComLog("lembretes", verificarLembretes), tz);
  _reagendar("eventos-proximos",  "0 18 * * *",       () => executarComLog("eventos-proximos", avisarEventosProximos), tz);
  _reagendar("tarefas-vencidas",  "0 20 * * *",       () => executarComLog("tarefas-vencidas", verificarTarefasVencidas), tz);
  _reagendar("tarefas-esquecidas","0 9 * * 1",        () => executarComLog("tarefas-esquecidas", verificarTarefasEsquecidas), tz);
  _reagendar("limpar-estados",    "1 0 * * *",        () => executarComLog("limpar-estados", limparEstadosAntigos), tz);
  _reagendar("limpar-logs",       "5 0 * * *",        () => executarComLog("limpar-logs", limparLogsAntigos), tz);
  _reagendar("eventos-passados",  "10 0 * * *",       () => executarComLog("eventos-passados", concluirEventosPassados), tz);

  console.log(`✅ Cron jobs: resumo ${hora}h | gastos ${HORA_LEMBRETE_GASTOS}h | lembretes 5min | provas 18h | vencidas 20h | esquecidas seg 9h | limpeza 00:01/05 | eventos passados 00:10 [tz: ${tz}]`);
}

function atualizarCronJobs(config) {
  iniciarCronJobs(config);
}

// Se o servidor estava fora do ar na hora de um aviso diário, manda ao voltar.
// Hospedagem gratuita reinicia o processo sem avisar, e o node-cron não recupera
// execução perdida.
async function recuperarAvisosPerdidos(config = {}) {
  const { supabase } = require("../services/supabase");
  const agr = agora();
  const diarios = [
    ["resumo-diario", parseInt(config.hora_lembrete ?? "6", 10), enviarResumoDiario],
    ["eventos-proximos", 18, avisarEventosProximos],
    ["tarefas-vencidas", 20, verificarTarefasVencidas],
    ["lembrete-gastos", HORA_LEMBRETE_GASTOS, lembrarGastos],
  ];

  for (const [nome, hora, fn] of diarios) {
    const minutosAtras = agr.getHours() * 60 + agr.getMinutes() - hora * 60;
    if (minutosAtras < 1 || minutosAtras > 6 * 60) continue;

    const desde = new Date(Date.now() - (minutosAtras + 2) * 60000).toISOString();
    const { data, error } = await supabase
      .from("cron_logs").select("id")
      .eq("nome_job", nome).in("status", ["sucesso", "em_progresso"])
      .gte("iniciado_em", desde).limit(1);
    if (error) { console.error("Erro ao checar avisos perdidos:", error.message); continue; }
    if (data.length === 0) await executarComLog(nome, fn);
  }
}

module.exports = {
  iniciarCronJobs, atualizarCronJobs, recuperarAvisosPerdidos,
  // Exported for testing
  verificarLembretes, avisarEventosProximos, enviarResumoDiario, lembrarGastos,
};
