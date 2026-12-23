import IconeProduto from "./IconeProduto";
import { fmtQtd } from "./format";

/**
 * Sabor sem pendência na grade da aba Estoque: foto do pacote, nome e o saldo
 * do local aberto. O card inteiro é o botão que abre a movimentação, já em
 * venda; editar fica dentro dessa janela.
 *
 * @param {object} produto - já na visão do local (ver produtosParaLocal)
 * @param {(produto: object) => void} onAbrir
 */
export default function ProdutoCard({ produto: p, onAbrir }) {
  return (
    <button onClick={() => onAbrir(p)} aria-label={`Registrar venda de ${p.nome}`}
      className="min-w-0 bg-cinza-900 border border-cinza-800 hover:border-roxo-700 active:bg-cinza-850 rounded-2xl px-2 py-3 sm:p-4 flex flex-col items-center text-center transition-colors">
      <IconeProduto p={p} className="w-16 h-16 sm:w-20 sm:h-20 text-[52px] sm:text-[64px]" />
      <span className="mt-2.5 text-xs sm:text-[13px] font-medium text-cinza-50 leading-tight max-w-full break-words">{p.nome}</span>
      <span className="mt-auto pt-2 text-base sm:text-lg font-bold text-roxo-400 leading-tight">{fmtQtd(p.estoque_atual, p.unidade)}</span>
    </button>
  );
}
