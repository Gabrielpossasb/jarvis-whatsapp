import IconeProduto from "./IconeProduto";
import { fmtFalta, fmtQtd } from "./format";

const COR = {
  transferir: "border-amber-500/40 text-amber-400 hover:bg-amber-500/10",
  entrada: "border-amber-500/40 text-amber-400 hover:bg-amber-500/10",
  comprar: "border-red-500/40 text-red-400 hover:bg-red-500/10",
};

/**
 * Sabor que precisa de alguma ação (ver `pendencia` em ./format.js). Tocar na
 * foto/nome abre a movimentação normal; o botão da direita resolve a pendência.
 *
 * @param {object} produto - já na visão do local (ver produtosParaLocal)
 * @param {{acao: "transferir"|"entrada"|"comprar", quantidade: number}} pend
 * @param {(produto: object) => void} onAbrir
 * @param {(produto: object, pend: object) => void} onResolver
 */
export default function CardPendencia({ produto: p, pend, onAbrir, onResolver }) {
  const qtd = `${fmtFalta(pend.quantidade)} ${p.unidade}`;
  const rotulo = pend.acao === "transferir" ? `Transferir ${qtd}`
    : pend.acao === "entrada" ? "Lançar entrada"
    : `Comprar ${qtd}`;

  return (
    <div className="min-w-0 bg-cinza-900 border border-cinza-800 rounded-2xl p-3 flex items-center gap-3">
      <button onClick={() => onAbrir(p)} aria-label={`Registrar venda de ${p.nome}`}
        className="flex items-center gap-3 min-w-0 flex-1 text-left">
        <IconeProduto p={p} className="w-12 h-12 text-[40px]" />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-cinza-50 leading-tight break-words">{p.nome}</span>
          <span className="block text-xs text-cinza-200 mt-1">
            {fmtQtd(p.estoque_atual, p.unidade)}
            {Number(p.estoque_minimo) > 0 && <span className="text-cinza-300"> · mín {fmtFalta(p.estoque_minimo)}</span>}
          </span>
        </span>
      </button>
      <button onClick={() => onResolver(p, pend)}
        className={`shrink-0 rounded-lg border px-2.5 py-2.5 sm:py-2 text-xs font-medium whitespace-nowrap transition-colors ${COR[pend.acao]}`}>
        {rotulo}
      </button>
    </div>
  );
}
