// Parser das listas coladas nos modais, uma linha por produto. Compartilhado
// por ModalContagem e ModalGerenciar: os dois aceitam o mesmo formato, que é
// como as listas chegam pelo WhatsApp.
//
// A regra de nome e quantidade é a mesma de utils/produtos.js no backend (os
// dois projetos não compartilham código): ao mudar uma, mudar a outra.

const NUM = String.raw`(\d[\d.,]*)`;
const UNIDADE = String.raw`(?:kgs?|quilos?|un|und|unid|unidades?)`;
const FORMATOS = [
  // "Abacaxi — 5 kg", "Abacaxi: 5". Aceita "—", "–" e "-" porque o teclado do
  // celular troca o hífen por travessão sozinho.
  { re: new RegExp(String.raw`^(.+?)\s*(?:[—–-]+|[:=])\s*${NUM}\s*${UNIDADE}?\.?$`, "i"), nome: 1, qtd: 2 },
  // "Abacaxi 5 kg"
  { re: new RegExp(String.raw`^(.+?)\s+${NUM}\s*${UNIDADE}?\.?$`, "i"), nome: 1, qtd: 2 },
  // "5 kg de abacaxi", "5x abacaxi"
  { re: new RegExp(String.raw`^${NUM}\s*(?:(?:${UNIDADE}|x)\s+)?(?:de\s+)?([^\d\s].*)$`, "i"), nome: 2, qtd: 1 },
];
const TEM_DATA = /\d{1,2}\/\d{1,2}/;

const PALAVRAS_IGNORADAS = new Set(["c", "com", "de", "da", "do", "e", "em", "polpa", "polpas", "kg", "un"]);

function palavras(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d)\s+(ml|g|l)\b/g, "$1$2")
    .split(/[^a-z0-9]+/)
    .filter(p => p && !PALAVRAS_IGNORADAS.has(p))
    .map(p => (p.length > 3 ? p.replace(/s$/, "") : p));
}

/** "1.500" é mil e quinhentos, "1.5" e "1,5" são um e meio. NaN se não der para ler. */
export function lerQuantidade(texto) {
  const s = String(texto).trim().replace(/[.,]+$/, "");
  if (/^\d+,\d+$/.test(s) || /^\d{1,3}(\.\d{3})+,\d+$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** "Abacaxi — 5 kg\nMorango 3" → [{ nome, quantidade }]. Linha com número que
 *  não dá para ler volta com quantidade null, para a tela avisar. Linha sem
 *  número (título, saudação) e linha com data são ignoradas. */
export function parsearTexto(texto) {
  return texto.split(/\r?\n/).flatMap(original => {
    const linha = original.replace(/[*_]+/g, "").replace(/^[\s•·>–—-]+/, "").trim();
    if (!/\d/.test(linha) || TEM_DATA.test(linha)) return [];
    for (const { re, nome, qtd } of FORMATOS) {
      const m = linha.match(re);
      const quantidade = m ? lerQuantidade(m[qtd]) : NaN;
      if (!isNaN(quantidade)) return [{ nome: m[nome].trim(), quantidade }];
    }
    return [{ nome: linha, quantidade: null }];
  });
}

/** Casa cada item com o cadastro, palavra por palavra. Com "contém",
 *  "Abacaxi hortelã" virava "Abacaxi" e "manga" virava "mangaba". Quando não
 *  há certeza, `produto` fica null e `motivo` diz por quê. */
export function resolverProdutosTexto(itens, produtos) {
  return itens.map(item => {
    if (item.quantidade == null) return { ...item, produto: null, motivo: "não entendi a quantidade desta linha" };
    const busca = palavras(item.nome);
    const candidatos = busca.length === 0 ? [] : produtos
      .map(p => ({ p, pal: palavras(p.nome) }))
      .filter(({ pal }) => busca.every(b => pal.includes(b)));
    const exatos = candidatos.filter(({ pal }) => pal.every(x => busca.includes(x)));
    const achados = (exatos.length > 0 ? exatos : candidatos).map(c => c.p);
    if (achados.length === 1) return { ...item, produto: achados[0], motivo: null };
    return {
      ...item,
      produto: null,
      motivo: achados.length > 1
        ? `qual deles? ${achados.map(p => p.nome).join(", ")}`
        : "produto não encontrado",
    };
  });
}
