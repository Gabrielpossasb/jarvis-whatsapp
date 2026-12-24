// Previsão dos próximos meses, calculada na hora a partir dos lançamentos.
// Quando o lançamento de verdade entra, ele toma o lugar da previsão. Só o que o
// usuário muda ou cria fica gravado, na tabela `previsoes` (migration 015).
import { mesesEntre, moverPeriodo, periodoDe } from "./periodo.js";

export const MESES_A_FRENTE = 6;
const MESES_DA_MEDIA = 3;
// Única categoria em que a meta é comparada com contas fixas, e não com compras.
export const CATEGORIA_ASSINATURAS = "Assinaturas";
const ehAssinatura = x => x.categoria === CATEGORIA_ASSINATURAS;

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

// Mês da primeira parcela: separa duas compras iguais na mesma loja.
const chaveDaCompra = (periodo, p) => `${chaveDe(p.nome)}|${p.total}|${mesesEntre("2000-01", periodo) - p.numero}`;

/** Ids de todas as parcelas já lançadas da mesma compra de `g` (só ele, se não for parcela). */
export function idsDaCompra(gastos, g) {
  const p = lerParcela(g), periodo = periodoDe(g);
  if (!p || !periodo) return [g.id];
  const chave = chaveDaCompra(periodo, p);
  // Duas compras iguais no mesmo mês têm a mesma chave: o valor separa, com folga
  // para o centavo que sobra na primeira parcela.
  return gastos.filter(x => {
    const q = lerParcela(x), mes = periodoDe(x);
    return q && mes && chaveDaCompra(mes, q) === chave && ehGasto(x) === ehGasto(g) && Math.abs(centavos(x.valor) - centavos(g.valor)) <= q.total;
  }).map(x => x.id);
}

/**
 * Contas fixas e parcelas esperadas em `alvo` que ainda não foram lançadas nele.
 *
 * @param {object[]} gastos - todos os lançamentos
 * @param {string} alvo - período "AAAA-MM", o atual ou um futuro
 * @param {string} atual - período de hoje
 * @param {object[]} [planejadas] - linhas da tabela `previsoes`
 */
export function contasPrevistas(gastos, alvo, atual, planejadas = []) {
  const lista = gastos.filter(ehGasto).filter(g => !ehPagamentoDeFatura(g) && Number(g.valor) > 0)
    .map(g => ({ g, periodo: periodoDe(g), parcela: lerParcela(g) }))
    .filter(x => x.periodo && x.periodo <= alvo);

  const parcelas = ultimosPorGrupo(
    lista.filter(x => x.parcela),
    x => chaveDaCompra(x.periodo, x.parcela)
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
  const mexidas = new Set(planejadas.map(p => p.id));
  const fixas = ultimosPorGrupo(lista.filter(x => !x.parcela && x.g.tipo === "fixa"), x => chaveDe(x.g.descricao))
    .filter(({ itens }) => !mexidas.has(idFixa(itens[0].g.descricao)))
    .filter(({ periodo, itens }) => periodo !== alvo && periodo >= (ultimoFechado[itens[0].g.meio_pagamento || ""] || ""))
    .map(({ periodo, itens }) => montar("fixa", itens[0].g.descricao, itens, periodo));

  const doMes = lista.filter(x => x.periodo === alvo).map(x => chaveDe(x.g.descricao));
  const minhas = planejadas
    .filter(p => p.tipo === "fixa" && apareceEm(p, alvo) && !doMes.some(d => ehOMesmo(p, d)))
    .map(p => paraConta(p, alvo));

  return [...fixas, ...minhas, ...parcelas].sort((a, b) => b.valor - a.valor);
}

function montar(tipo, nome, itens, vistoEm, extra) {
  const { g } = itens[0];
  return {
    id: tipo === "fixa" ? idFixa(g.descricao) : `${tipo}:${g.id}`, tipo, nome, vistoEm, gastoIds: itens.map(x => x.g.id), valor: somar(itens.map(x => x.g)),
    categoria: g.categoria, meio_pagamento: g.meio_pagamento, dia: String(g.data || "").match(/^\d{1,2}/)?.[0], ...extra,
  };
}

const idFixa = descricao => `fixa:${chaveDe(descricao)}`;

// ── Contas planejadas (tabela `previsoes`) ──

export function valorInteiro(p, periodo) {
  const ajuste = p.ajustes?.[periodo];
  if (ajuste != null) return Number(ajuste);
  if (p.cortado || (p.inicio && periodo < p.inicio) || (p.fim && periodo > p.fim)) return 0;
  return Number(p.valor || 0);
}
const minhaParte = (valor, p) => Math.round(centavos(valor) / (1 + (p.dividido_com?.length || 0))) / 100;
export const valorNoMes = (p, periodo) => minhaParte(valorInteiro(p, periodo), p);
export const economiaDoCorte = p => minhaParte(p.valor, p);

// Zerada só neste mês continua na lista, senão não daria para desfazer.
const apareceEm = (p, periodo) => valorInteiro(p, periodo) > 0 || (!p.cortado && p.ajustes?.[periodo] != null);

// Conta automática: nome igual. Criada à mão ("Luz"): basta a palavra aparecer no extrato.
function ehOMesmo(p, descricao) {
  if (p.id.startsWith("fixa:")) return p.id === `fixa:${descricao}`;
  return ` ${descricao.replace(/[^A-Z0-9]+/g, " ")} `.includes(` ${chaveDe(p.nome).replace(/[^A-Z0-9]+/g, " ").trim()} `);
}

const paraConta = (p, periodo) => ({
  id: p.id, tipo: p.tipo, nome: p.nome, categoria: p.categoria, meio_pagamento: p.conta,
  dia: p.dia_cobranca, valor: valorNoMes(p, periodo), planejada: p,
});

/** Linha pronta para gravar a partir de uma conta automática ou já planejada. */
export function paraPlanejada(c) {
  return c.planejada || {
    id: c.id, tipo: "fixa", nome: c.nome, categoria: c.categoria || null, conta: c.meio_pagamento || null, valor: c.valor,
    inicio: null, fim: null, ajustes: {}, dia_cobranca: Number(c.dia) || null, dividido_com: [], cortado: false, valor_antes: null, nota: null,
  };
}

/** Muda o valor só em `periodo` ou dele em diante, sem mexer nos meses antes dele. */
export function mudarValor(p, periodo, valor, soNesteMes, atual) {
  if (soNesteMes) return { ...p, ajustes: { ...p.ajustes, [periodo]: valor } };
  const ajustes = Object.fromEntries(Object.entries(p.ajustes || {}).filter(([m]) => m < periodo));
  for (let m = atual; m < periodo; m = moverPeriodo(m, 1)) {
    if ((!p.inicio || m >= p.inicio) && ajustes[m] == null) ajustes[m] = valorInteiro(p, m);
  }
  return { ...p, valor, ajustes, valor_antes: valor < Number(p.valor) ? Number(p.valor) : null };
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

// Dia a dia e ganhos: o que já foi lançado na categoria consome o plano dela; categoria
// sem plano soma por fora. Sem nenhum plano, vale a média.
function planoOuMedia(planos, lancados, media) {
  if (!planos.length) return Math.max(media, somar(lancados));
  const porCategoria = new Map();
  const de = c => porCategoria.get(c) || porCategoria.set(c, { plano: 0, real: 0 }).get(c);
  for (const p of planos) de(p.categoria || "").plano += centavos(p.valor);
  for (const g of lancados) de(g.categoria || "").real += centavos(g.valor);
  return [...porCategoria.values()].reduce((s, { plano, real }) => s + Math.max(plano, real), 0) / 100;
}

export function preverMes(gastos, alvo, atual, planejadas = []) {
  const contas = contasPrevistas(gastos, alvo, atual, planejadas);
  const planos = tipo => planejadas.filter(p => p.tipo === tipo && apareceEm(p, alvo)).map(p => paraConta(p, alvo))
    .sort((a, b) => b.valor - a.valor);
  const orcamentos = planos("orcamento"), ganhosPlanejados = planos("ganho");
  const lancados = gastos.filter(g => periodoDe(g) === alvo);
  const doMes = lancados.filter(g => ehGasto(g) && !ehPagamentoDeFatura(g));
  const total = tipo => somar(contas.filter(c => c.tipo === tipo));
  const media = medias(gastos, atual);

  const parcelas = somar([{ valor: total("parcela") }, ...doMes.filter(lerParcela)]);
  const fixas = somar([{ valor: total("fixa") }, ...doMes.filter(g => !lerParcela(g) && g.tipo === "fixa")]);
  // O que já foi lançado conta; o orçamento ou a média só completa o que falta.
  // A meta de assinaturas fica de fora: elas já estão somadas nas contas fixas.
  const diaADia = planoOuMedia(orcamentos.filter(o => !ehAssinatura(o)), doMes.filter(ehDiaADia), media.diaADia);
  const ganhos = planoOuMedia(ganhosPlanejados, lancados.filter(g => !ehGasto(g)), media.ganhos);
  const certo = somar([{ valor: fixas }, { valor: parcelas }]);
  return {
    contas, orcamentos, ganhosPlanejados, lancados, fixas, parcelas, certo, diaADia, ganhos, mesesDaMedia: media.meses, falta: somar(contas),
    sobra: somar([{ valor: ganhos }, { valor: -certo }, { valor: -diaADia }]),
  };
}

/**
 * Meta de cada categoria ao lado do gasto do mês. Nas assinaturas o total inclui
 * o que ainda vai cair: o valor do mês anterior, até o lançamento de verdade entrar.
 *
 * @param {object} previsao - saída de `preverMes`
 * @returns {{metas: {categoria: string, assinaturas: boolean, planos: object[], meta: number, gasto: number, aCair: number, total: number}[], semMeta: number}}
 */
export function metasDoMes({ contas, orcamentos, lancados }) {
  const compras = lancados.filter(ehDiaADia);
  const montarMeta = (categoria, assinaturas, gastos, previstas) => {
    const planos = orcamentos.filter(o => (o.categoria || "") === categoria);
    const gasto = somar(gastos), aCair = somar(previstas);
    return { categoria, assinaturas, planos, meta: somar(planos), gasto, aCair, total: somar([{ valor: gasto }, { valor: aCair }]) };
  };

  const assinaturas = montarMeta(CATEGORIA_ASSINATURAS, true,
    lancados.filter(g => ehAssinatura(g) && ehGasto(g) && !lerParcela(g) && !ehPagamentoDeFatura(g)),
    contas.filter(c => ehAssinatura(c) && c.tipo === "fixa"));
  const categorias = [...new Set(orcamentos.filter(o => !ehAssinatura(o)).map(o => o.categoria || ""))];
  const outras = categorias.map(c => montarMeta(c, false, compras.filter(g => (g.categoria || "") === c), []))
    .sort((a, b) => b.meta - a.meta);

  return {
    metas: [...(assinaturas.total || assinaturas.meta ? [assinaturas] : []), ...outras],
    semMeta: somar(compras.filter(g => !ehAssinatura(g) && !categorias.includes(g.categoria || ""))),
  };
}

// Dívida primeiro, depois compras, o resto do maior para o menor, e "Outros" no fim.
const ordemDaCategoria = c => (/D[IÍ]VIDA|EMPR[EÉ]STIMO/.test(chaveDe(c)) ? 0 : chaveDe(c) === "COMPRAS" ? 1 : !c || chaveDe(c) === "OUTROS" ? 3 : 2);

/** Separa uma lista de contas por categoria: [{ categoria, total, itens }]. */
export function separarPorCategoria(lista) {
  const grupos = new Map();
  for (const x of lista) grupos.set(x.categoria || "", [...(grupos.get(x.categoria || "") || []), x]);
  return [...grupos].map(([categoria, itens]) => ({ categoria, itens, total: somar(itens) }))
    .sort((a, b) => ordemDaCategoria(a.categoria) - ordemDaCategoria(b.categoria) || b.total - a.total);
}

/** "1.234,56", "74,90" e "74.90" viram número; nulo se não der para ler. */
export function lerValor(texto) {
  let s = String(texto ?? "").replace(/R\$|\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  return /^\d+(\.\d+)?$/.test(s) ? centavos(s) / 100 : null;
}
