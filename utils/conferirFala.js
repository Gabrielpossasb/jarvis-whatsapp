// ─────────────────────────────────────────────
//  utils/conferirFala.js — Confere se a IA mudou o que a pessoa disse
// ─────────────────────────────────────────────
//
// A IA arruma o texto falado, mas um valor trocado vira gasto errado no banco.
// Aqui a conferência é por conta, não por IA: todo número do texto arrumado
// precisa ter sido dito, e número ou "não" que sumiu precisa de um motivo.

const { lerQuantidade } = require("./produtos");

const UNIDADES = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
};
const DEZENAS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CENTENAS = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
};
const VALOR = { ...UNIDADES, ...DEZENAS, ...CENTENAS };

const CORRECAO = /\b(nao|quer dizer|alias|digo|ou melhor|melhor dizendo|na verdade|corrigindo|errei|espera|perai|desculpa)\b/;
const NEGACAO = /\b(nao|nunca|nem)\b/;

const simples = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// "trinta e cinco" = 35, mas "quinze e noventa" são dois números (R$ 15,90).
const cabe = (soma, v) => (v < 10 && soma % 10 === 0 && soma % 100 >= 20) || (v < 100 && v > 0 && soma >= 100 && soma % 100 === 0);

/** Números na ordem em que aparecem, por extenso ou em algarismos. */
function lerNumeros(texto) {
  const partes = simples(texto).match(/\d+(?:[.,]\d+)*|[a-z]+/g) || [];
  const numeros = [];
  let milhar = 0, soma = null;
  const fechar = () => {
    if (soma !== null || milhar) numeros.push(milhar + (soma || 0));
    milhar = 0; soma = null;
  };
  partes.forEach((p, i) => {
    if (/^\d/.test(p)) {
      fechar();
      const n = lerQuantidade(p);
      if (Number.isNaN(n)) p.split(/[.,]/).forEach(x => numeros.push(Number(x)));
      else if (partes[i + 1] === "mil") milhar = n * 1000;
      else numeros.push(n);
    } else if (p === "mil") {
      if (milhar && soma === null) return; // "2 mil": o algarismo já contou
      if (milhar) fechar();
      milhar = (soma ?? 1) * 1000;
      soma = null;
    } else if (VALOR[p] !== undefined) {
      const v = VALOR[p];
      if (soma !== null && !cabe(soma, v)) fechar();
      soma = (soma ?? 0) + v;
    } else if (p !== "e") fechar();
  });
  fechar();
  return numeros;
}

/**
 * @param {string} original - o que o microfone entendeu
 * @param {string} arrumado - o que a IA devolveu
 * @returns {string|null} o que a pessoa precisa conferir, ou null se está tudo certo
 */
function conferirFala(original, arrumado) {
  const ditos = lerNumeros(original), escritos = lerNumeros(arrumado);
  const aceitos = new Set(ditos);
  // "trinta reais e cinquenta centavos" e "quinze e noventa" viram R$ 30,50 e R$ 15,90.
  const centavos = new Map();
  ditos.forEach((n, i) => {
    const c = ditos[i + 1];
    if (Number.isInteger(n) && c > 0 && c < 100) centavos.set(Math.round(n * 100 + c) / 100, [n, c]);
  });
  if (/\bmeio\b|\bmeia\b/.test(simples(original))) for (const n of [0, ...ditos]) aceitos.add(n + 0.5);

  // "um" é quase sempre artigo ("um lanche"): entrar ou sair não muda o sentido.
  const novo = escritos.find(n => n !== 1 && !aceitos.has(n) && !centavos.has(n));
  if (novo !== undefined) return `Confira o número ${String(novo).replace(".", ",")}`;

  const mantidos = new Set(escritos);
  for (const n of escritos) if (!aceitos.has(n)) for (const p of centavos.get(n) || []) mantidos.add(p);
  for (const n of escritos) if (n % 1 === 0.5) { mantidos.add(n - 0.5); mantidos.add(6); }
  const sumiu = ditos.filter(n => n !== 1 && !mantidos.has(n));
  const cru = simples(original);
  if (sumiu.length && !CORRECAO.test(cru)) return `Você disse ${String(sumiu[0]).replace(".", ",")}, e ele saiu do texto`;
  if (!sumiu.length && NEGACAO.test(cru) && !NEGACAO.test(simples(arrumado))) return "Você disse \"não\", e ele saiu do texto";
  return null;
}

module.exports = { conferirFala, lerNumeros };
