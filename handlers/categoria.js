// ─────────────────────────────────────────────
//  handlers/categoria.js — Descobre a categoria pelo que a pessoa disse
// ─────────────────────────────────────────────

const { supabase } = require("../services/supabase");
const { getCategorias } = require("../services/categorias");
const { escolherCategoriaIA } = require("../services/openai");
const { motivoFalha } = require("../utils/motivoFalha");

const MAX_LETRAS = 500;
const chave = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const LIGACOES = new Set(["e", "eh", "da", "do", "de", "na", "no", "a", "o", "categoria", "isso", "foi", "para", "pra", "coloca", "bota", "muda"]);

// "é da moto", "categoria casa": disse o nome, não precisa de IA.
function categoriaDita(texto, categorias) {
  const resto = chave(texto).split(" ").filter(p => !LIGACOES.has(p)).join(" ");
  return categorias.find(c => chave(c) === chave(texto) || (resto && chave(c) === resto)) || null;
}

// As metas ensinam onde cada coisa fica: "Mercado" está em Alimentação.
async function buscarMetas(categorias) {
  const { data, error } = await supabase.from("previsoes").select("nome, categoria").eq("tipo", "orcamento");
  if (error) { console.error("Categoria sem as metas:", error.message); return []; }
  return (data || []).filter(m => categorias.includes(m.categoria));
}

/**
 * Só sugere: quem grava é a tela, que sabe quais lançamentos mudam juntos.
 * Responde { categoria, opcoes }: categoria nula quando não dá para ter certeza.
 */
async function handleEscolherCategoria(req, res) {
  const { descricao, valor, natureza } = req.body || {};
  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim().slice(0, MAX_LETRAS) : "";
  if (!texto) return res.status(400).json({ erro: "texto obrigatório" });
  try {
    const ganho = natureza === "ganho";
    const categorias = Object.keys(await getCategorias(ganho ? "ganho" : "gasto"));
    const dita = categoriaDita(texto, categorias);
    if (dita) return res.json({ categoria: dita, opcoes: [] });

    const r = await escolherCategoriaIA({
      descricao: String(descricao || "").slice(0, 200), valor: Number(valor) || null, ganho, texto, categorias,
      metas: ganho ? [] : await buscarMetas(categorias),
    });
    // A IA às vezes devolve um nome que não existe: só vale o que está na lista.
    const existente = nome => categorias.find(c => chave(c) === chave(nome)) || null;
    const escolhida = existente(r.categoria);
    const opcoes = [...new Set([escolhida, ...(Array.isArray(r.opcoes) ? r.opcoes.map(existente) : [])].filter(Boolean))].slice(0, 3);
    res.json(escolhida && r.certeza === true ? { categoria: escolhida, opcoes: [] } : { categoria: null, opcoes });
  } catch (err) {
    console.error("Erro ao escolher categoria:", err.status || "", err.message);
    res.status(500).json({ erro: motivoFalha(err) });
  }
}

module.exports = { handleEscolherCategoria };
