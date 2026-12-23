// ─────────────────────────────────────────────
//  handlers/psh.js — Comandos do negócio Polpa Santa Helena
// ─────────────────────────────────────────────
//
// Cobre pelo chat o que a aba Financeiro cobre pela web: registrar venda,
// lançar despesa operacional, atualizar preço e consultar o resultado.
//
// Segue o padrão do projeto (ver handlers/faculdade.js): gate rápido por
// regex antes de gastar uma chamada de IA, e a IA sempre com uma saída
// formal de "não sei fazer isso" (`nao_suportado`) em vez de forçar a
// interpretação mais próxima do schema.
//
// Venda NÃO grava direto: pede confirmação via pending-states, porque
// mexe em estoque e dinheiro ao mesmo tempo e um erro de interpretação
// sairia caro. Despesa e preço gravam direto (afetam uma linha só e são
// triviais de corrigir).

const { supabase } = require("../services/supabase");
const { extrairComandoPSHIA } = require("../services/openai");
const { salvarEstado } = require("../services/pending-states");
const { encontrarProduto, descreverNaoEncontrado } = require("../utils/produtos");
const { CONFIG } = require("../config");

// Gate rápido: só chama a IA se a mensagem tiver cara de negócio. Palavras
// de dinheiro/venda sozinhas não bastam (senão engoliria gasto pessoal),
// por isso o gate exige ou um termo do negócio, ou um verbo de venda.
const TERMOS_NEGOCIO = /\b(polpa|polpas|psh|santa\s*helena|a[çc]a[íi]|freezer|c[âa]mara|revenda|fornecedor)\b/i;
const VERBOS_VENDA = /\b(vendi|vendeu|vendemos|saiu|sa[íi]ram|entreguei)\b/i;
const TERMOS_FINANCEIRO = /\b(lucro|lucrei|lucrou|margem|faturei|faturamento|receita|cmv|custo)\b/i;
const TERMOS_PRECO = /\b(pre[çc]o|custa|custando|kg|subiu|baixou|aumentou)\b/i;
// "transferi" é específico o bastante pra passar sozinho. Verbos vagos
// ("passei", "puxei", "tirei") ficam de fora de propósito: sozinhos
// disparariam a IA em qualquer conversa do dia a dia — quando são sobre o
// negócio, a frase quase sempre traz "câmara" ou "freezer", que já estão
// em TERMOS_NEGOCIO.
const VERBOS_TRANSFERENCIA = /\b(transferi|transferiu|transferimos|transferir|transfer[êe]ncia)\b/i;

// Sinal antes do "R$" ("-R$ 20,00", não "R$ -20,00") — lucro e caixa
// ficam negativos com frequência e o segundo formato lê mal.
const fmtMoeda = v => {
  const n = Number(v || 0);
  return `${n < 0 ? "-" : ""}R$ ${Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
};
const fmtQtd = (v, u) => `${Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${u || ""}`.trim();

// O servidor roda em UTC: sem o fuso, depois das 20h já seria "amanhã".
const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: CONFIG.TIMEZONE });

function separarItens(itensCmd, produtos) {
  const itens = [];
  const naoEncontrados = [];
  for (const item of itensCmd) {
    const { produto, opcoes } = encontrarProduto(item.produto, produtos);
    if (produto) itens.push({ produto, quantidade: Number(item.quantidade) });
    else naoEncontrados.push(descreverNaoEncontrado(item.produto, opcoes));
  }
  return { itens, naoEncontrados };
}

// Movimentação e saldo são gravados juntos no banco (migrations/013), que
// devolve o saldo já atualizado. Nunca calcular o saldo aqui e gravar por cima.
async function gravarMovimentacoes(itens) {
  const { data, error } = await supabase.rpc("psh_registrar_movimentacoes", { p_itens: itens });
  return { error, porId: Object.fromEntries((data || []).map(p => [p.id, p])) };
}

// ── Detecção ──────────────────────────────────────────────────────
async function detectarComandoPSH(texto) {
  const temNegocio = TERMOS_NEGOCIO.test(texto);
  const temVenda = VERBOS_VENDA.test(texto);
  const temFinanceiro = TERMOS_FINANCEIRO.test(texto);
  const temPreco = TERMOS_PRECO.test(texto);
  const temTransferencia = VERBOS_TRANSFERENCIA.test(texto);
  if (!temNegocio && !temVenda && !temFinanceiro && !temTransferencia && !(temPreco && temNegocio)) return null;

  const { data: produtos } = await supabase
    .from("estoque_produtos")
    .select("id, nome, unidade, preco, preco_compra, estoque_atual, estoque_atual_camara")
    .eq("ativo", true);
  if (!produtos || produtos.length === 0) return null;

  const { data: cats } = await supabase
    .from("categorias").select("nome").eq("tipo", "psh_despesa");

  const cmd = await extrairComandoPSHIA(texto, produtos, (cats || []).map(c => c.nome));
  if (!cmd) return null;
  return { cmd, produtos };
}

// ── Despacho ──────────────────────────────────────────────────────
async function processarComandoPSH({ cmd, produtos }, remoteJid, texto) {
  if (cmd.modo === "nao_suportado") {
    await salvarEstado(remoteJid, "esclarecimento", {
      tipoOrigem: "psh", textoOriginal: texto, contextoParcial: null,
    });
    return { texto: `🤔 Entendi que é sobre a Polpa Santa Helena, mas ${cmd.motivo}\n\nPode reformular?` };
  }
  if (cmd.modo === "venda") return prepararVenda(cmd, produtos, remoteJid);
  if (cmd.modo === "transferencia") return registrarTransferencia(cmd, produtos);
  if (cmd.modo === "despesa") return lancarDespesa(cmd);
  if (cmd.modo === "preco") return atualizarPreco(cmd, produtos);
  if (cmd.modo === "consulta") return responderConsulta(cmd, produtos);
  return null;
}

// ── Transferência câmara → freezer ────────────────────────────────
// Grava direto, sem confirmação, no mesmo espírito da contagem por texto
// (handlers/estoque.js): não movimenta dinheiro, só realoca entre os dois
// locais. A câmara pode ficar negativa: sinaliza que falta lançar a entrada.
async function registrarTransferencia(cmd, produtos) {
  const { itens, naoEncontrados } = separarItens(cmd.itens, produtos);

  if (itens.length === 0) {
    return { texto: `⚠️ Não encontrei no estoque: _${naoEncontrados.join(", ")}_` };
  }

  const { error, porId } = await gravarMovimentacoes(itens.map(i => ({
    produto_id: i.produto.id, tipo: "transferencia", quantidade: i.quantidade, local: "freezer",
  })));
  if (error) return { texto: `❌ Erro ao registrar a transferência, nada foi alterado: ${error.message}` };

  const linhas = [`🔄 *Transferência registrada!*`, ""];
  for (const i of itens) {
    const u = i.produto.unidade;
    const novoFreezer = Number(porId[i.produto.id].estoque_atual);
    const novaCamara = Number(porId[i.produto.id].estoque_atual_camara);
    const freezer = novoFreezer - i.quantidade;
    const camara = novaCamara + i.quantidade;
    linhas.push(`• *${i.produto.nome}* — ${fmtQtd(i.quantidade, u)}`);
    // Câmara negativa é lançamento anterior à contagem/entrada, não erro — mas
    // o aviso lembra que falta registrar o pedido que a abasteceu.
    const faltaEntrada = novaCamara < 0 ? "  ⚠️ falta lançar a entrada" : "";
    linhas.push(`   ❄️ ${fmtQtd(camara, u)} → ${fmtQtd(novaCamara, u)}${faltaEntrada}`);
    // Saldo que estava negativo e voltou ao positivo: a venda adiantada
    // finalmente "fechou", vale sinalizar.
    const fechou = freezer < 0 && novoFreezer >= 0 ? "  ✅ saldo regularizado" : "";
    linhas.push(`   🧊 ${fmtQtd(freezer, u)} → ${fmtQtd(novoFreezer, u)}${fechou}`);
  }
  if (naoEncontrados.length > 0) linhas.push(`\n⚠️ Não encontrados: _${naoEncontrados.join(", ")}_`);
  return { texto: linhas.join("\n") };
}

// ── Venda (pede confirmação) ──────────────────────────────────────
async function prepararVenda(cmd, produtos, remoteJid) {
  const separados = separarItens(cmd.itens, produtos);
  const { naoEncontrados } = separados;
  const itens = separados.itens.map(({ produto: p, quantidade }) => ({
    produto_id: p.id, nome: p.nome, unidade: p.unidade,
    quantidade, preco: p.preco,
    estoque_atual: Number(p.estoque_atual),
  }));

  if (itens.length === 0) {
    return { texto: `⚠️ Não encontrei no estoque: _${naoEncontrados.join(", ")}_` };
  }

  const total = itens.reduce((s, i) => s + i.quantidade * Number(i.preco || 0), 0);
  const semPreco = itens.filter(i => i.preco == null);
  const semSaldo = itens.filter(i => i.quantidade > i.estoque_atual);

  await salvarEstado(remoteJid, "venda_psh", { itens, cliente: cmd.cliente || null });

  const linhas = ["🧾 *Confirmar venda:*", ""];
  for (const i of itens) {
    linhas.push(`• *${i.nome}* — ${fmtQtd(i.quantidade, i.unidade)}${i.preco != null ? ` = ${fmtMoeda(i.quantidade * i.preco)}` : " _(sem preço de venda)_"}`);
  }
  linhas.push("", `💰 Total: *${fmtMoeda(total)}*`);
  if (cmd.cliente) linhas.push(`👤 Cliente: ${cmd.cliente}`);
  if (semPreco.length > 0) linhas.push(`\n⚠️ ${semPreco.length} produto(s) sem preço de venda cadastrado.`);
  if (semSaldo.length > 0) {
    linhas.push(`\n⚠️ Estoque do freezer insuficiente: ${semSaldo.map(i => `${i.nome} (tem ${fmtQtd(i.estoque_atual, i.unidade)})`).join(", ")}`);
  }
  if (naoEncontrados.length > 0) linhas.push(`\n⚠️ Ficaram de fora: _${naoEncontrados.join(", ")}_`);
  linhas.push("\nConfirma? (sim/não)");

  return {
    texto: linhas.join("\n"),
    opcoes: { botoes: [{ texto: "✅ Sim", valor: "sim" }, { texto: "❌ Não", valor: "não" }] },
  };
}

// Chamado pelo webhook quando o usuário confirma o estado "venda_psh".
// Grava só a movimentação de estoque — o lançamento financeiro nasce do
// trigger no banco (migrations/010_psh_financeiro.sql), então não há
// insert de receita aqui.
async function confirmarVendaPSH(estado) {
  const { itens, cliente } = estado;
  const { error, porId } = await gravarMovimentacoes(itens.map(i => ({
    produto_id: i.produto_id, tipo: "venda", quantidade: i.quantidade, local: "freezer", pessoa: cliente || null,
  })));
  if (error) return `❌ Erro ao registrar a venda, nada foi gravado: ${error.message}`;

  const total = itens.reduce((s, i) => s + i.quantidade * Number(i.preco || 0), 0);
  const linhas = [`✅ *Venda registrada!* ${fmtMoeda(total)}`, ""];
  for (const i of itens) {
    // Saldo devolvido pelo banco: o guardado antes da confirmação pode estar velho.
    const restante = Number(porId[i.produto_id].estoque_atual);
    const aviso = restante < 0 ? " ⚠️ _falta transferir da câmara_" : "";
    linhas.push(`• ${i.nome}: ${fmtQtd(i.quantidade, i.unidade)} → restam ${fmtQtd(restante, i.unidade)}${aviso}`);
  }
  if (cliente) linhas.push(`\n👤 ${cliente}`);
  return linhas.join("\n");
}

// ── Despesa operacional ───────────────────────────────────────────
async function lancarDespesa(cmd) {
  const { error } = await supabase.from("psh_lancamentos").insert({
    tipo: "despesa",
    valor: Number(cmd.valor),
    descricao: cmd.descricao || cmd.categoria || "Despesa",
    categoria: cmd.categoria || "Outros",
    data: hojeISO(),
  });
  if (error) return { texto: `❌ Erro ao lançar a despesa: ${error.message}` };

  return { texto: `🧾 *Despesa lançada no PSH*\n\n${cmd.descricao || cmd.categoria}\n💸 ${fmtMoeda(cmd.valor)}${cmd.categoria ? `\n🏷️ ${cmd.categoria}` : ""}` };
}

// ── Preço de compra/venda ─────────────────────────────────────────
async function atualizarPreco(cmd, produtos) {
  const { produto: p, opcoes } = encontrarProduto(cmd.produto, produtos);
  if (!p) return { texto: `⚠️ Não encontrei no estoque: ${descreverNaoEncontrado(cmd.produto, opcoes)}` };

  const campo = cmd.campo === "compra" ? "preco_compra" : "preco";
  const anterior = p[campo];
  const { error } = await supabase.from("estoque_produtos")
    .update({ [campo]: Number(cmd.valor) }).eq("id", p.id);
  if (error) return { texto: `❌ Erro ao atualizar o preço: ${error.message}` };

  const compra = campo === "preco_compra" ? Number(cmd.valor) : p.preco_compra;
  const venda = campo === "preco" ? Number(cmd.valor) : p.preco;

  const linhas = [
    `💲 *${p.nome}* — preço de ${cmd.campo} atualizado`,
    `${anterior != null ? `${fmtMoeda(anterior)} → ` : ""}*${fmtMoeda(cmd.valor)}* por ${p.unidade}`,
  ];
  if (compra != null && venda != null) {
    const lucro = venda - compra;
    const margem = venda > 0 ? (lucro / venda) * 100 : 0;
    linhas.push(`\n📈 Lucro: *${fmtMoeda(lucro)}*/${p.unidade} · margem ${margem.toFixed(1)}%`);
  } else {
    linhas.push(`\n_Falta cadastrar o preço de ${compra == null ? "compra" : "venda"} pra calcular a margem._`);
  }
  return { texto: linhas.join("\n") };
}

// ── Consulta de resultado ─────────────────────────────────────────
async function responderConsulta(cmd, produtos) {
  // Margem de um produto é cadastro puro, não depende de lançamento.
  if (cmd.escopo === "produto" && cmd.produto) {
    const { produto: p, opcoes } = encontrarProduto(cmd.produto, produtos);
    if (!p) return { texto: `⚠️ Não encontrei no estoque: ${descreverNaoEncontrado(cmd.produto, opcoes)}` };

    const linhas = [`📊 *${p.nome}*`, ""];
    linhas.push(`Compra: ${p.preco_compra != null ? fmtMoeda(p.preco_compra) : "não cadastrado"}/${p.unidade}`);
    linhas.push(`Venda: ${p.preco != null ? fmtMoeda(p.preco) : "não cadastrado"}/${p.unidade}`);
    if (p.preco != null && p.preco_compra != null) {
      const lucro = Number(p.preco) - Number(p.preco_compra);
      const margem = p.preco > 0 ? (lucro / p.preco) * 100 : 0;
      linhas.push(`\n📈 Lucro: *${fmtMoeda(lucro)}*/${p.unidade} · margem *${margem.toFixed(1)}%*`);
    }
    const geral = Number(p.estoque_atual || 0) + Number(p.estoque_atual_camara || 0);
    linhas.push(`\n📦 Estoque: ${fmtQtd(geral, p.unidade)} (${p.estoque_atual}🧊 · ${p.estoque_atual_camara}❄️)`);

    const { data: vendas } = await supabase
      .from("psh_lancamentos").select("valor, quantidade")
      .eq("tipo", "venda").eq("produto_id", p.id);
    if (vendas && vendas.length > 0) {
      const qtd = vendas.reduce((s, v) => s + Number(v.quantidade || 0), 0);
      const receita = vendas.reduce((s, v) => s + Number(v.valor || 0), 0);
      linhas.push(`\n💚 Já vendido: ${fmtQtd(qtd, p.unidade)} · ${fmtMoeda(receita)}`);
    }
    return { texto: linhas.join("\n") };
  }

  // Resultado do período. Mesma apuração da aba Financeiro: o custo que
  // entra no lucro é o do que foi VENDIDO (CMV), não o das compras do mês
  // — senão um mês de pedido grande apareceria como prejuízo.
  const inicioMes = hojeISO().slice(0, 8) + "01";
  const PAGINA = 1000; // máximo de linhas que a API devolve por vez
  const lancs = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    let query = supabase.from("psh_lancamentos").select("*");
    if (cmd.periodo !== "tudo") query = query.gte("data", inicioMes);
    const { data, error } = await query.order("id").range(inicio, inicio + PAGINA - 1);
    if (error) return { texto: `❌ Erro ao consultar o financeiro: ${error.message}` };
    lancs.push(...data);
    if (data.length < PAGINA) break;
  }

  if (lancs.length === 0) {
    return { texto: "📊 Nenhum lançamento no período ainda." };
  }

  const vendas = lancs.filter(l => l.tipo === "venda");
  const receita = vendas.reduce((s, l) => s + Number(l.valor || 0), 0);
  const totalCompras = lancs.filter(l => l.tipo === "compra").reduce((s, l) => s + Number(l.valor || 0), 0);
  const despesas = lancs.filter(l => l.tipo === "despesa").reduce((s, l) => s + Number(l.valor || 0), 0);

  let cmv = 0;
  let semCusto = 0;
  for (const l of vendas) {
    if (l.custo_unitario == null) { semCusto++; continue; }
    cmv += Number(l.quantidade || 0) * Number(l.custo_unitario);
  }

  const lucro = receita - cmv - despesas;
  const margem = receita > 0 ? (lucro / receita) * 100 : 0;
  const periodo = cmd.periodo === "tudo" ? "Desde o início" : "Este mês";

  const linhas = [
    `📊 *Polpa Santa Helena — ${periodo}*`, "",
    `💚 Receita: *${fmtMoeda(receita)}* _(${vendas.length} venda(s))_`,
    `📦 Custo do vendido: ${fmtMoeda(cmv)}`,
    `🧾 Despesas: ${fmtMoeda(despesas)}`,
    "",
    `📈 Lucro: *${fmtMoeda(lucro)}* · margem *${margem.toFixed(1)}%*`,
    `💵 Caixa: ${fmtMoeda(receita - totalCompras - despesas)} _(compras do período: ${fmtMoeda(totalCompras)})_`,
  ];
  if (semCusto > 0) linhas.push(`\n⚠️ ${semCusto} venda(s) de produto sem preço de compra — o lucro está superestimado.`);

  return { texto: linhas.join("\n") };
}

module.exports = { detectarComandoPSH, processarComandoPSH, confirmarVendaPSH };
