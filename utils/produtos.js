// ─────────────────────────────────────────────
//  utils/produtos.js — Casa nome e quantidade digitados com o cadastro
// ─────────────────────────────────────────────
//
// Mesma regra de jarvis-web/src/pages/Estoque/parseTexto.js (os dois projetos
// não compartilham código): ao mudar uma, mudar a outra.

const PALAVRAS_IGNORADAS = new Set(["c", "com", "de", "da", "do", "e", "em", "polpa", "polpas", "kg", "un"]);

function palavras(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d)\s+(ml|g|l)\b/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter(p => p && !PALAVRAS_IGNORADAS.has(p))
    .map(p => (p.length > 3 ? p.replace(/s$/, "") : p));
}

// Compara palavra por palavra. Com "contém", "Abacaxi hortelã" virava "Abacaxi"
// e "manga" virava "mangaba". Na dúvida devolve null: melhor perguntar do que
// mexer no produto errado.
function encontrarProduto(nome, produtos) {
  const busca = palavras(nome);
  if (busca.length === 0) return { produto: null, opcoes: [] };
  const candidatos = produtos
    .map(p => ({ p, pal: palavras(p.nome) }))
    .filter(({ pal }) => busca.every(b => pal.includes(b)));
  const exatos = candidatos.filter(({ pal }) => pal.every(x => busca.includes(x)));
  const achados = (exatos.length > 0 ? exatos : candidatos).map(c => c.p);
  return achados.length === 1
    ? { produto: achados[0], opcoes: [] }
    : { produto: null, opcoes: achados };
}

// "1.500" é mil e quinhentos, "1.5" e "1,5" são um e meio. NaN se não der para ler.
function lerQuantidade(texto) {
  const s = String(texto).trim().replace(/[.,]+$/, "");
  if (/^\d+,\d+$/.test(s) || /^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

function descreverNaoEncontrado(nome, opcoes) {
  return opcoes.length > 0 ? `${nome} (qual? ${opcoes.map(p => p.nome).join(" ou ")})` : nome;
}

module.exports = { encontrarProduto, lerQuantidade, descreverNaoEncontrado };
