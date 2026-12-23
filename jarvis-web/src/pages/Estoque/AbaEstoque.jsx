import ProdutoCard from "./ProdutoCard";
import CardPendencia from "./CardPendencia";
import { CATEGORIAS, fmtQtd, pendencia, produtosParaLocal } from "./format";

const ORDEM = { transferir: 0, entrada: 1, comprar: 2 };

function Titulo({ children, total, cor }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold text-cinza-100 mb-3">
      {children}
      <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${cor}`}>{total}</span>
    </h2>
  );
}

const LOCAIS = [["freezer", "Freezer"], ["camara_fria", "Câmara fria"]];

/**
 * Aba "Estoque": um local por vez, primeiro o que precisa de ação e depois o
 * resto por categoria. O número no botão do outro local avisa que lá também há
 * pendência, para ela não ficar escondida.
 *
 * @param {object[]} produtos - lista original, com os campos dos dois locais
 * @param {"freezer"|"camara_fria"} local
 * @param {(local: string) => void} onTrocarLocal
 * @param {(produto: object) => void} onAbrir - abre a movimentação do sabor
 * @param {(produto: object, pend: object) => void} onResolver - botão da pendência
 */
export default function AbaEstoque({ produtos, local, onTrocarLocal, onAbrir, onResolver }) {
  const comPend = produtosParaLocal(produtos, local)
    .map((p, i) => ({ p, pend: pendencia(produtos[i], local) }));
  const pendentes = comPend.filter(x => x.pend).sort((a, b) => ORDEM[a.pend.acao] - ORDEM[b.pend.acao]);
  const certos = comPend.filter(x => !x.pend).map(x => x.p);
  const grupos = CATEGORIAS
    .map(cat => ({ cat, itens: certos.filter(p => p.categoria === cat) }))
    .filter(g => g.itens.length > 0);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 md:px-6 py-5">
      <div className="grid grid-cols-2 gap-1 p-1 mb-6 bg-cinza-900 border border-cinza-800 rounded-2xl">
        {LOCAIS.map(([l, label]) => {
          const total = produtosParaLocal(produtos, l)
            .filter(p => p.unidade === "kg")
            .reduce((s, p) => s + Number(p.estoque_atual || 0), 0);
          const avisos = produtos.filter(p => pendencia(p, l)).length;
          return (
            <button key={l} onClick={() => onTrocarLocal(l)} aria-pressed={local === l} data-testid={`local-${l}`}
              className={`rounded-xl px-2 py-2.5 transition-colors ${local === l ? "bg-cinza-800 text-cinza-50" : "text-cinza-200 hover:text-cinza-50"}`}>
              <span className="flex items-center justify-center gap-1.5 text-sm font-semibold">
                {label}
                {avisos > 0 && (
                  <span className="text-[11px] font-bold rounded-full px-1.5 bg-amber-500/15 text-amber-400">{avisos}</span>
                )}
              </span>
              <span className="block text-xs mt-0.5 text-cinza-300">{fmtQtd(total, "kg")}</span>
            </button>
          );
        })}
      </div>

      {pendentes.length > 0 && (
        <section className="mb-8">
          <Titulo total={pendentes.length} cor="bg-amber-500/15 text-amber-400">Precisa de você</Titulo>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {pendentes.map(({ p, pend }) => (
              <CardPendencia key={p.id} produto={p} pend={pend} onAbrir={onAbrir} onResolver={onResolver} />
            ))}
          </div>
        </section>
      )}

      {certos.length > 0 && (
        <section>
          <Titulo total={certos.length} cor="bg-emerald-500/15 text-emerald-400">Tudo certo</Titulo>
          {grupos.map(({ cat, itens }) => (
            <div key={cat} className="mb-7">
              {grupos.length > 1 && <div className="text-xs text-cinza-300 mb-2.5">{cat}</div>}
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4">
                {itens.map(p => <ProdutoCard key={p.id} produto={p} onAbrir={onAbrir} />)}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
