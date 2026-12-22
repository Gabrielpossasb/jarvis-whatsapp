// ─────────────────────────────────────────────
//  services/lembretes.js — Quais lembretes estão na hora de sair
// ─────────────────────────────────────────────

const { DIAS_SEMANA } = require("../config");
const { formatarData, resolverData } = require("../utils/date");
const { recorreBateDia } = require("./tarefas");

const ANTECEDENCIA_MIN = 60;
// Atraso máximo aceito. Cobre reinício do servidor sem ressuscitar aviso velho.
const TOLERANCIA_MIN = 30;

function parsearHora(texto) {
  const m = String(texto || "").trim().match(/^(\d{1,2})(?::|h)(\d{2})?$/i);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  return h < 24 && min < 60 ? { h, min } : null;
}

function noDia(dia, hora) {
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), hora.h, hora.min);
}

// Compara por janela, não por igualdade de minuto: com igualdade, tarefa às
// 14:10 ou criada em cima da hora nunca avisava.
//
// `chave` identifica o aviso pela própria data e hora e é gravada em
// lembrete_enviado. Remarcar a tarefa muda a chave e reativa o aviso, inclusive
// quando a edição vem da tela de Tarefas, que grava direto no banco.
function calcularLembretes(tarefas, agr) {
  const hoje = formatarData(agr);
  const diaHoje = DIAS_SEMANA[agr.getDay()];
  const saida = [];

  const incluir = (tarefa, tipo, chave, falta) => {
    if (!tarefa.lembreteEnviado.split(" | ").includes(chave)) saida.push({ tarefa, tipo, chave, falta });
  };

  for (const t of tarefas) {
    if (t.status === "Concluída") continue;
    const ehRecorrente = t.recorrente && t.recorrente !== "Não";
    const feitaHoje = ehRecorrente && t.dataConclusao === hoje;

    const hora = parsearHora(t.hora);
    if (hora && ehRecorrente) {
      const falta = (noDia(agr, hora) - agr) / 60000;
      if (!feitaHoje && recorreBateDia(t.recorrente, diaHoje) && falta <= 0 && falta >= -TOLERANCIA_MIN) {
        incluir(t, "recorrente", `rec:${hoje} ${t.hora}`, falta);
      }
    } else if (hora) {
      const dia = resolverData(t.data, agr);
      const falta = dia ? (noDia(dia, hora) - agr) / 60000 : NaN;
      if (falta <= ANTECEDENCIA_MIN && falta >= -TOLERANCIA_MIN) {
        incluir(t, "unica", `unica:${t.data} ${t.hora}`, falta);
      }
    }

    const horaLembrete = parsearHora(t.horaLembrete);
    if (horaLembrete && !feitaHoje && recorreBateDia(t.diasLembrete, diaHoje)) {
      const falta = (noDia(agr, horaLembrete) - agr) / 60000;
      if (falta <= 0 && falta >= -TOLERANCIA_MIN) {
        incluir(t, "programado", `prog:${hoje} ${t.horaLembrete}`, falta);
      }
    }
  }
  return saida;
}

// Guarda só a última chave de cada tipo; uma tarefa pode ter dois tipos ao
// mesmo tempo (recorrente + lembrete programado).
function juntarChave(atual, chave) {
  const prefixo = chave.slice(0, chave.indexOf(":") + 1);
  const outras = String(atual || "").split(" | ").filter(c => /^(rec|unica|prog):/.test(c) && !c.startsWith(prefixo));
  return [...outras, chave].join(" | ");
}

module.exports = { calcularLembretes, juntarChave, parsearHora };
