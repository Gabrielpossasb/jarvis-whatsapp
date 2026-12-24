import { corDaCategoria, fmt } from "../lib/financas";
import { CATEGORIA_ASSINATURAS } from "../lib/previsao";

const COLUNAS = "grid grid-cols-[minmax(0,1fr)_88px_88px_12px] gap-x-2 items-baseline";

function Situacao({ meta: m }) {
  if (m.assinaturas && m.aCair > 0) {
    return <span className="text-cinza-300">{m.gasto > 0 ? `${fmt(m.gasto)} já lançados, ` : ""}{fmt(m.aCair)} ainda {m.gasto > 0 ? "vão" : "vai"} cair</span>;
  }
  if (!m.meta) return m.gasto > 0 ? <span className="text-cinza-300">tudo já lançado</span> : null;
  if (m.total > m.meta) return null;
  return <span className="text-cinza-300">{m.total ? `ainda pode gastar ${fmt(m.meta - m.total)}` : "nada lançado ainda"}</span>;
}

function Barra({ meta: m }) {
  if (!m.meta) return null;
  const parte = v => `${Math.min(100, (v / m.meta) * 100)}%`;
  const cor = m.total > m.meta ? "#f87171" : corDaCategoria(m.categoria);
  return (
    <div className="relative h-1.5 mt-2 rounded-full bg-cinza-800 overflow-hidden">
      <div className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: parte(m.total), background: cor }} />
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: parte(m.gasto), background: cor }} />
    </div>
  );
}

function Meta({ meta: m, edicao }) {
  const unica = m.planos.length === 1 ? m.planos[0] : null;
  const varias = m.planos.length > 1;
  const nome = m.assinaturas ? "Assinaturas" : unica ? unica.nome : m.categoria || "Sem categoria";
  const passou = m.meta > 0 && m.total > m.meta;
  // Uma meta só: a linha inteira abre ela. Sem meta nas assinaturas: abre para criar.
  const abrir = !edicao ? undefined
    : unica ? () => edicao.abrir(unica)
    : !varias && m.assinaturas ? () => edicao.nova("orcamento", { nome: "Assinaturas", categoria: CATEGORIA_ASSINATURAS })
    : undefined;
  const Caixa = abrir ? "button" : "div";

  return (
    <div className="border-t border-cinza-850">
      <Caixa onClick={abrir} className={`block w-full text-left px-4 py-3 ${abrir ? "hover:bg-cinza-850 transition-colors" : ""}`}>
        <div className={COLUNAS}>
          <span className="text-sm font-medium text-cinza-100 break-words">{nome}</span>
          <span className={`text-right text-sm font-semibold tabular-nums whitespace-nowrap ${passou ? "text-red-400" : "text-cinza-50"}`}>{fmt(m.total)}</span>
          <span className={`text-right text-sm tabular-nums whitespace-nowrap ${m.meta ? "text-cinza-200" : "text-roxo-400"}`}>{m.meta ? fmt(m.meta) : edicao ? "Definir" : "—"}</span>
          <span aria-hidden="true" className="text-right text-cinza-300">{abrir ? "›" : ""}</span>
        </div>
        <Barra meta={m} />
        <div className="flex flex-wrap gap-x-1.5 text-xs mt-1.5">
          {!m.assinaturas && !varias && nome !== m.categoria && <span style={{ color: corDaCategoria(m.categoria) }}>{m.categoria || "Sem categoria"}</span>}
          {passou && <span className="text-red-400">passou {fmt(m.total - m.meta)}</span>}
          <Situacao meta={m} />
        </div>
      </Caixa>
      {varias && m.planos.map(p => (
        <button key={p.id} disabled={!edicao} onClick={() => edicao.abrir(p)}
          className={`${COLUNAS} w-full text-left pl-7 pr-4 py-2.5 enabled:hover:bg-cinza-850 transition-colors`}>
          <span className="text-xs text-cinza-200 break-words">{p.nome}</span>
          <span />
          <span className="text-right text-xs text-cinza-300 tabular-nums whitespace-nowrap">{fmt(p.valor)}</span>
          <span aria-hidden="true" className="text-right text-cinza-300">{edicao ? "›" : ""}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Meta de cada categoria ao lado do que já foi gasto. Nas assinaturas entra
 * também o que ainda vai cair, porque elas se repetem todo mês.
 *
 * @param {object[]} metas - saída de `metasDoMes` (lib/previsao.js)
 * @param {number} semMeta - gasto do dia a dia em categorias sem meta
 * @param {object|null} edicao - ações de `PrevisaoEditavel`, ou null para só leitura
 */
export default function MetasDoMes({ metas, semMeta, edicao }) {
  if (!metas.length && !edicao) return null;
  return (
    <div className="bg-cinza-900 border border-cinza-800 rounded-2xl overflow-hidden">
      <div className={`${COLUNAS} px-4 py-3`}>
        <span className="text-sm font-semibold text-cinza-50">Metas do mês</span>
        <span className="text-right text-xs text-cinza-300">Gasto</span>
        <span className="text-right text-xs text-cinza-300">Meta</span>
      </div>
      {metas.map(m => <Meta key={m.categoria} meta={m} edicao={edicao} />)}
      {semMeta > 0 && (
        <div className={`${COLUNAS} px-4 py-3 border-t border-cinza-850 text-sm text-cinza-200`}>
          <span>Outras categorias, sem meta</span><span className="text-right tabular-nums whitespace-nowrap">{fmt(semMeta)}</span>
        </div>
      )}
      {edicao && <button onClick={() => edicao.nova("orcamento")} className="w-full text-left px-4 py-3 border-t border-cinza-850 text-sm text-roxo-400 hover:bg-cinza-850">+ Adicionar meta</button>}
    </div>
  );
}
