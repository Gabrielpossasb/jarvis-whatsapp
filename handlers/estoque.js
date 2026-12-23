// ─────────────────────────────────────────────
//  handlers/estoque.js — Contagem e atualização de estoque
// ─────────────────────────────────────────────

const { supabase } = require("../services/supabase");
const { encontrarProduto, lerQuantidade, descreverNaoEncontrado } = require("../utils/produtos");

const LINHA_CONTAGEM = /^(.+?)\s*[—–-]+\s*([\d,\.]+)\s*(kg|un)?\s*$/i;

function parsearContagemEstoque(texto) {
  const linhas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const itens = [];
  for (const linha of linhas) {
    const m = linha.match(LINHA_CONTAGEM);
    if (m) {
      const qtd = lerQuantidade(m[2]);
      if (!isNaN(qtd) && qtd >= 0) {
        itens.push({ nome: m[1].trim(), quantidade: qtd, unidade: (m[3] || "").toLowerCase() || null });
      }
    }
  }
  return itens;
}

function normalizarNome(s) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

async function processarContagemEstoque(itens) {
  const { data: produtos } = await supabase
    .from("estoque_produtos")
    .select("id, nome, unidade, estoque_atual")
    .eq("ativo", true);

  if (!produtos || produtos.length === 0) return "⚠️ Nenhum produto cadastrado no estoque.";

  const atualizados = [];
  const naoEncontrados = [];
  const semAlteracao = [];

  for (const item of itens) {
    const { produto, opcoes } = encontrarProduto(item.nome, produtos);
    if (!produto) { naoEncontrados.push(descreverNaoEncontrado(item.nome, opcoes)); continue; }

    const novoValor = item.quantidade;
    const valorAtual = Number(produto.estoque_atual);
    if (novoValor === valorAtual) { semAlteracao.push(produto.nome); continue; }

    atualizados.push({ produto, novoValor, valorAtual });
  }

  if (atualizados.length === 0) {
    const linhas = ["📦 *Contagem recebida — sem alterações.*"];
    if (naoEncontrados.length > 0) linhas.push(`\n⚠️ Não encontrados: ${naoEncontrados.join(", ")}`);
    return linhas.join("\n");
  }

  const { error } = await supabase.rpc("psh_registrar_movimentacoes", {
    p_itens: atualizados.map(({ produto, novoValor }) => ({
      produto_id: produto.id, tipo: "contagem", quantidade: novoValor, local: "freezer",
    })),
  });
  if (error) return `❌ Erro ao salvar a contagem, nada foi alterado: ${error.message}`;

  let msg = `📦 *Estoque atualizado! ${atualizados.length} produto(s):*\n`;
  for (const { produto, novoValor, valorAtual } of atualizados) {
    const delta = novoValor - valorAtual;
    const sinal = delta > 0 ? `▲ +${Math.abs(delta).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}` : `▼ -${Math.abs(delta).toLocaleString("pt-BR", { minimumFractionDigits: 1 })}`;
    msg += `\n• *${produto.nome}*: ${valorAtual.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} → ${novoValor.toLocaleString("pt-BR", { minimumFractionDigits: 1 })} ${produto.unidade} _(${sinal})_`;
  }
  if (naoEncontrados.length > 0) msg += `\n\n⚠️ Não encontrados: _${naoEncontrados.join(", ")}_`;
  return msg;
}

module.exports = { parsearContagemEstoque, normalizarNome, processarContagemEstoque };
