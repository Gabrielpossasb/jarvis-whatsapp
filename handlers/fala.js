// ─────────────────────────────────────────────
//  handlers/fala.js — Arruma o texto falado antes de ele virar mensagem
// ─────────────────────────────────────────────

const { supabase } = require("../services/supabase");
const { listarTodas } = require("../services/categorias");
const { arrumarFalaIA } = require("../services/openai");
const { conferirFala } = require("../utils/conferirFala");
const { motivoFalha } = require("../utils/motivoFalha");

const MAX_LETRAS = 2000;
const CACHE_MS = 5 * 60 * 1000;
let cache = null; // { palavras, ate }

// Nomes que a pessoa usa e o microfone erra ("poucas" no lugar de "polpas").
async function buscarVocabulario() {
  if (cache && Date.now() < cache.ate) return cache.palavras;
  const nomes = async (consulta, campo) => {
    const { data, error } = await consulta;
    if (error) throw error;
    return [...new Set((data || []).map(l => l[campo]).filter(Boolean))];
  };
  const [categorias, produtos, disciplinas] = await Promise.all([
    listarTodas().then(l => [...new Set(l.map(c => c.nome))]),
    nomes(supabase.from("estoque_produtos").select("nome").eq("ativo", true), "nome"),
    nomes(supabase.from("faculdade_aulas").select("disciplina").eq("ativo", true), "disciplina"),
  ]);
  cache = { palavras: { categorias, produtos, disciplinas }, ate: Date.now() + CACHE_MS };
  return cache.palavras;
}

/**
 * Nunca falha: no pior caso devolve o que a pessoa disse, do jeito que veio.
 * `motivo` diz por que não arrumou, para o registro de uso.
 * @returns {Promise<{texto: string, duvida: string|null, motivo?: string}>}
 */
async function arrumarFala(original) {
  const cru = { texto: original, duvida: null };
  // "sim", "cancelar", "tudo certo": não há o que arrumar, e são confirmações.
  if (original.split(/\s+/).length <= 2 || original.length > MAX_LETRAS) return cru;
  try {
    const vocabulario = await buscarVocabulario().catch(err => {
      console.error("Fala sem vocabulário:", err.message);
      return { categorias: [], produtos: [], disciplinas: [] };
    });
    const { texto, duvida } = await arrumarFalaIA(original, vocabulario);
    const arrumado = typeof texto === "string" ? texto.trim() : "";
    // Arrumar encurta ou mantém. Se cresceu muito, a IA respondeu ou inventou.
    if (!arrumado || arrumado.length > original.length * 1.5 + 20) return { ...cru, motivo: "resposta da IA vazia ou longa demais" };
    // Mexeu em número ou num "não": passou do limite. Fica o que foi dito.
    const mudou = conferirFala(original, arrumado);
    if (mudou) return { ...cru, motivo: `recusado: ${mudou}. A IA mandou: ${arrumado}` };
    return { texto: arrumado, duvida: (typeof duvida === "string" && duvida.trim()) || null };
  } catch (err) {
    console.error("Erro ao arrumar fala:", err.status || "", err.message);
    return { ...cru, motivo: motivoFalha(err) };
  }
}

async function handleArrumarFala(req, res) {
  const texto = typeof req.body?.texto === "string" ? req.body.texto.trim() : "";
  if (!texto) return res.status(400).json({ erro: "texto obrigatório" });
  res.json(await arrumarFala(texto));
}

module.exports = { handleArrumarFala, arrumarFala };
