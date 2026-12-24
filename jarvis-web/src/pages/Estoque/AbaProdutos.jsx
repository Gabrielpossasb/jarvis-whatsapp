import { useState } from "react";
import IconeProduto from "./IconeProduto";
import { CATEGORIAS, fmtFalta, fmtMoeda, fmtPct, calcLucro, estoqueGeral } from "./format";

const COLUNAS = "grid items-center gap-x-4 px-4 grid-cols-[minmax(0,1fr)_84px_84px_104px_112px_88px]";

const corMargem = m =>
  m == null ? "text-cinza-300" : m >= 30 ? "text-emerald-400" : m >= 15 ? "text-amber-400" : "text-red-400";

const moeda = v => (v == null ? "—" : fmtMoeda(Number(v).toFixed(2)));

// Quanto vale o estoque dos dois locais, a preço de venda e a preço de custo.
function valores(p) {
  const { margem, lucro, venda, compra } = calcLucro(p);
  const total = estoqueGeral(p);
  return {
    margem, lucro, venda, compra, total,
    valorVenda: venda == null ? null : total * venda,
    valorCusto: compra == null ? null : total * compra,
  };
}

function Dado({ rotulo, children }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-cinza-300">{rotulo}</div>
      <div className="text-sm text-cinza-50 tabular-nums mt-0.5">{children}</div>
    </div>
  );
}

// No celular a tabela não cabe: os mesmos dados viram um card.
function CardProduto({ p, onEditar }) {
  const v = valores(p);
  return (
    <button onClick={() => onEditar(p)}
      className="w-full text-left bg-cinza-900 border border-cinza-800 rounded-2xl p-3.5 active:bg-cinza-850 transition-colors">
      <div className="flex items-center gap-3">
        <IconeProduto p={p} className="w-12 h-12 text-[40px]" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-cinza-50 break-words leading-tight">{p.nome}</span>
          <span className={`block text-xs mt-1 ${corMargem(v.margem)}`}>
            {v.margem == null ? "sem margem" : `margem ${fmtPct(v.margem)}`}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 mt-3.5 pt-3.5 border-t border-cinza-800">
        <Dado rotulo="Compra">{moeda(v.compra)}</Dado>
        <Dado rotulo="Venda">{moeda(v.venda)}</Dado>
        <Dado rotulo="Estoque total">{fmtFalta(v.total)} {p.unidade}</Dado>
        <Dado rotulo="Valor total">{moeda(v.valorVenda)}</Dado>
      </div>
    </button>
  );
}

function CabecalhoTabela() {
  return (
    <div className={`${COLUNAS} py-2.5 border-b border-cinza-800 text-xs text-cinza-300`}>
      <span>Produto</span>
      <span className="text-right">Compra</span>
      <span className="text-right">Venda</span>
      <span className="text-right">Estoque total</span>
      <span className="text-right">Valor total</span>
      <span className="text-right">Lucro</span>
    </div>
  );
}

function LinhaProduto({ p, onEditar, ultima }) {
  const v = valores(p);
  return (
    <button onClick={() => onEditar(p)}
      className={`${COLUNAS} w-full py-3 text-left text-sm tabular-nums hover:bg-cinza-850 transition-colors
        ${ultima ? "" : "border-b border-cinza-850"}`}>
      <span className="flex items-center gap-3 min-w-0">
        <IconeProduto p={p} className="w-10 h-10 text-[32px]" />
        <span className="font-medium text-cinza-50 truncate">{p.nome}</span>
      </span>
      <span className="text-right text-cinza-100">{moeda(v.compra)}</span>
      <span className="text-right text-cinza-100">{moeda(v.venda)}</span>
      <span className="text-right text-cinza-50">
        {fmtFalta(v.total)} {p.unidade}
        <span className="block text-[11px] text-cinza-300">
          {fmtFalta(Number(p.estoque_atual || 0))} + {fmtFalta(Number(p.estoque_atual_camara || 0))}
        </span>
      </span>
      <span className="text-right font-semibold text-cinza-50">
        {moeda(v.valorVenda)}
        {v.valorCusto != null && <span className="block text-[11px] font-normal text-cinza-300">custo {moeda(v.valorCusto)}</span>}
      </span>
      <span className={`text-right ${corMargem(v.margem)}`}>
        {moeda(v.lucro)}
        {v.margem != null && <span className="block text-[11px]">{fmtPct(v.margem)}</span>}
      </span>
    </button>
  );
}

/**
 * Aba "Produtos": todos os produtos com preço de compra, preço de venda,
 * estoque somado dos dois locais, valor total desse estoque e lucro por kg/un.
 * Clicar numa linha abre a edição do produto, onde ficam a foto e os preços.
 *
 * Só leitura: nenhuma escrita acontece aqui, tudo passa por onEditar.
 *
 * @param {object[]} produtos - lista "crua" (com os dois estoques e os dois preços)
 * @param {(produto: object) => void} onEditar
 * @param {() => void} onNovo
 */
export default function AbaProdutos({ produtos, onEditar, onNovo }) {
  const [ordem, setOrdem] = useState("categoria"); // "categoria" | "margem" | "lucro" | "estoque"

  const semPreco = produtos.filter(p => p.preco_compra == null || p.preco == null).length;

  const capitalParado = produtos.reduce(
    (s, p) => s + estoqueGeral(p) * Number(p.preco_compra || 0), 0);
  const receitaPotencial = produtos.reduce(
    (s, p) => s + estoqueGeral(p) * Number(p.preco || 0), 0);
  // Só produtos com os dois preços: sem o custo, a venda inteira viraria lucro.
  const lucroPotencial = produtos.reduce(
    (s, p) => s + estoqueGeral(p) * (calcLucro(p).lucro || 0), 0);

  // Ordenação por categoria mantém os grupos (é a visão de conferência);
  // as outras ordens achatam tudo numa lista só, porque o ponto ali é
  // justamente comparar produtos entre categorias.
  const grupos = ordem === "categoria"
    ? CATEGORIAS.map(cat => ({ cat, itens: produtos.filter(p => p.categoria === cat) }))
      .filter(g => g.itens.length > 0)
    : [{
      cat: null,
      itens: [...produtos].sort((a, b) => {
        if (ordem === "estoque") return estoqueGeral(b) - estoqueGeral(a);
        const va = ordem === "margem" ? calcLucro(a).margem : calcLucro(a).lucro;
        const vb = ordem === "margem" ? calcLucro(b).margem : calcLucro(b).lucro;
        // Produtos sem preço cadastrado vão pro fim em vez de virarem "0".
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return vb - va;
      }),
    }];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-6 pt-5 pb-3 flex items-center justify-between gap-3 shrink-0">
        <h2 className="text-sm font-semibold text-cinza-100">{produtos.length} produtos</h2>
        <button onClick={onNovo}
          className="text-xs font-medium px-3 py-2.5 sm:py-2 rounded-lg border border-roxo-700/50 text-roxo-400 hover:bg-roxo-700/13 transition-colors">
          ＋ Novo produto
        </button>
      </div>

      <div className="px-4 md:px-6 pb-3 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
        {[["categoria", "Por categoria"], ["margem", "Maior margem"], ["lucro", "Maior lucro"], ["estoque", "Maior estoque"]].map(([v, label]) => (
          <button key={v} onClick={() => setOrdem(v)}
            className={`px-3.5 py-2 sm:px-3 sm:py-1 rounded-full text-xs border transition-all whitespace-nowrap shrink-0
              ${ordem === v
                ? "border-roxo-700 bg-roxo-700/13 text-roxo-400"
                : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-6 pb-4">
        {/* Resumo do capital em estoque */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-4">
          {[
            { label: "Custo do estoque", valor: capitalParado, cor: "text-amber-400", dica: "estoque × preço de compra" },
            { label: "Se vender tudo", valor: receitaPotencial, cor: "text-cinza-100", dica: "estoque × preço de venda" },
            { label: "Lucro potencial", valor: lucroPotencial, cor: lucroPotencial >= 0 ? "text-emerald-400" : "text-red-400", dica: "só dos produtos com preço de compra e de venda" },
          ].map(c => (
            <div key={c.label} className="bg-cinza-900 border border-cinza-800 rounded-xl px-2 sm:px-3 py-2 sm:py-2.5 min-w-0" title={c.dica}>
              <div className="text-[11px] sm:text-xs text-cinza-300 mb-1 leading-tight">{c.label}</div>
              {/* tabular-nums + text-[11px] no mobile: "R$ 1.234,56" em três
                  colunas de ~110px estourava a caixa com a fonte padrão. */}
              <div className={`tabular-nums text-xs sm:text-base font-semibold truncate ${c.cor}`}>
                {fmtMoeda(c.valor)}
              </div>
            </div>
          ))}
        </div>

        {semPreco > 0 && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <span className="text-xs text-amber-400">
              {semPreco} produto(s) sem preço de compra ou de venda. Toque no produto para completar.
            </span>
          </div>
        )}

        <div className="lg:hidden grid grid-cols-1 gap-6">
          {grupos.map(({ cat, itens }) => (
            <div key={cat || "todos"} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {cat && (
                <div className="sm:col-span-2 text-xs text-cinza-300">{cat}</div>
              )}
              {itens.map(p => (
                <CardProduto key={p.id} p={p} onEditar={onEditar} />
              ))}
            </div>
          ))}
        </div>

        <div className="hidden lg:block bg-cinza-900 border border-cinza-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <div style={{ minWidth: "700px" }}>
              <CabecalhoTabela />
              {grupos.map(({ cat, itens }) => (
                <div key={cat || "todos"}>
                  {cat && (
                    <div className="px-4 py-2 bg-cinza-950/50 text-xs text-cinza-300">
                      {cat}
                    </div>
                  )}
                  {itens.map((p, i) => (
                    <LinhaProduto key={p.id} p={p} onEditar={onEditar} ultima={i === itens.length - 1} />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="text-xs text-cinza-300 mt-3">
          Valor total = estoque do freezer e da câmara × preço de venda.
        </div>
      </div>
    </div>
  );
}
