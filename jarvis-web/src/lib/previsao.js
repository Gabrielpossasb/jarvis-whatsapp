// Previsão dos próximos meses, calculada na hora a partir dos lançamentos.
// Nada é gravado: quando o lançamento de verdade entra, ele toma o lugar da previsão.
import { mesesEntre, periodoDe } from "./periodo.js";

export const MESES_A_FRENTE = 6;
const MESES_DA_MEDIA = 3;

const centavos = v => Math.round(Number(v || 0) * 100);
const somar = lista => lista.reduce((s, g) => s + centavos(g.valor), 0) / 100;
const ehGasto = g => g.natureza !== "ganho";
const chaveDe = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

// As compras da fatura já estão lançadas uma a uma: contar também o pagamento
// dela dobraria o valor. "Parcela da fatura" (financiamento) é conta de verdade.
export const ehPagamentoDeFatura = g => /^FATURA\b|\b(PAGAMENTO|PAGTO|PGTO|PAG)\b.*\bFATURA\b/.test(chaveDe(g.descricao));

// "MERCADO LIVRE-2/6". Sem o hífen só vale em gasto fixo: "PIX 05/12" é data.
export function lerParcela(g) {
  const m = String(g.descricao || "").match(/^(.*?)(\s*-\s*|\s+|\s*\()(?:parcela\s+)?(\d{1,2})\s*\/\s*(\d{1,2})\)?\s*$/i);
  if (!m) return null;
  const numero = Number(m[3]), total = Number(m[4]);
  if (total < 2 || numero < 1 || numero > total) return null;
  if (!m[2].includes("-") && g.tipo !== "fixa" && !/parcela/i.test(g.descricao)) return null;
  return { nome: m[1].trim(), numero, total };
}

export function statusDoPeriodo(periodo, atual) {
  return periodo < atual ? "concluido" : periodo === atual ? "atual" : "previsao";
}

// Junta por grupo só os lançamentos do último mês em que o grupo apareceu.
function ultimosPorGrupo(lista, chave) {
  const grupos = new Map();
  for (const x of lista) {
    const k = chave(x), g = grupos.get(k);
    if (!g || x.periodo > g.periodo) grupos.set(k, { periodo: x.periodo, itens: [x] });
    else if (x.periodo === g.periodo) g.itens.push(x);
  }
  return [...grupos.values()];
}

/**
 * Contas fixas e parcelas esperadas em `alvo` que ainda não foram lançadas nele.
 *
 * @param {object[]} gastos - todos os lançamentos
 * @param {string} alvo - período "AAAA-MM", o atual ou um futuro
 * @param {string} atual - período de hoje
 */
export function contasPrevistas(gastos, alvo, atual) {
  const lista = gastos.filter(ehGasto).filter(g => !ehPagamentoDeFatura(g) && Number(g.valor) > 0)
    .map(g => ({ g, periodo: periodoDe(g), parcela: lerParcela(g) }))
    .filter(x => x.periodo && x.periodo <= alvo);

  const parcelas = ultimosPorGrupo(
    lista.filter(x => x.parcela),
    // Mês da primeira parcela: separa duas compras iguais na mesma loja.
    ({ periodo, parcela: p }) => `${chaveDe(p.nome)}|${p.total}|${mesesEntre("2000-01", periodo) - p.numero}`
  ).flatMap(({ periodo, itens }) => {
    const { nome, numero, total } = itens[0].parcela;
    const n = numero + mesesEntre(periodo, alvo);
    return periodo === alvo || n > total ? [] : [montar("parcela", nome, itens, periodo, { numero: n, total })];
  });

  // Conta fixa que sumiu do último mês fechado foi cancelada. O mês é visto por
  // conta (Nubank, Mercado Pago), porque um extrato costuma chegar antes do outro.
  const ultimoFechado = {};
  for (const { g, periodo } of lista) {
    const c = g.meio_pagamento || "";
    if (periodo < atual && periodo > (ultimoFechado[c] || "")) ultimoFechado[c] = periodo;
  }
  const fixas = ultimosPorGrupo(lista.filter(x => !x.parcela && x.g.tipo === "fixa"), x => chaveDe(x.g.descricao))
    .filter(({ periodo, itens }) => periodo !== alvo && periodo >= (ultimoFechado[itens[0].g.meio_pagamento || ""] || ""))
    .map(({ periodo, itens }) => montar("fixa", itens[0].g.descricao, itens, periodo));

  return [...fixas, ...parcelas].sort((a, b) => b.valor - a.valor);
}

function montar(tipo, nome, itens, vistoEm, extra) {
  const { g } = itens[0];
  return {
    id: `${tipo}:${g.id}`, tipo, nome, vistoEm, valor: somar(itens.map(x => x.g)),
    categoria: g.categoria, meio_pagamento: g.meio_pagamento, dia: String(g.data || "").match(/^\d{1,2}/)?.[0], ...extra,
  };
}

// Média dos últimos meses fechados que têm lançamento, para o que não se repete igual.
export function medias(gastos, atual) {
  const fechados = [...new Set(gastos.map(periodoDe).filter(p => p && p < atual))].sort().slice(-MESES_DA_MEDIA);
  if (!fechados.length) return { meses: 0, ganhos: 0, diaADia: 0 };
  const base = gastos.filter(g => fechados.includes(periodoDe(g)));
  const media = lista => Math.round(centavos(somar(lista)) / fechados.length) / 100;
  return { meses: fechados.length, ganhos: media(base.filter(g => !ehGasto(g))), diaADia: media(base.filter(ehDiaADia)) };
}
const ehDiaADia = g => ehGasto(g) && g.tipo !== "fixa" && !lerParcela(g) && !ehPagamentoDeFatura(g);

export function preverMes(gastos, alvo, atual) {
  const contas = contasPrevistas(gastos, alvo, atual);
  const lancados = gastos.filter(g => periodoDe(g) === alvo);
  const doMes = lancados.filter(g => ehGasto(g) && !ehPagamentoDeFatura(g));
  const total = tipo => somar(contas.filter(c => c.tipo === tipo));
  const media = medias(gastos, atual);

  const parcelas = somar([{ valor: total("parcela") }, ...doMes.filter(lerParcela)]);
  const fixas = somar([{ valor: total("fixa") }, ...doMes.filter(g => !lerParcela(g) && g.tipo === "fixa")]);
  // O que já foi lançado conta; a média só completa o que falta.
  const diaADia = Math.max(media.diaADia, somar(doMes.filter(ehDiaADia)));
  const ganhos = Math.max(media.ganhos, somar(lancados.filter(g => !ehGasto(g))));
  const certo = somar([{ valor: fixas }, { valor: parcelas }]);
  return {
    contas, lancados, fixas, parcelas, certo, diaADia, ganhos, mesesDaMedia: media.meses, falta: somar(contas),
    sobra: somar([{ valor: ganhos }, { valor: -certo }, { valor: -diaADia }]),
  };
}
