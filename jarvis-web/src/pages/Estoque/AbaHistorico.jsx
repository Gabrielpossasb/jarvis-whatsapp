import { useState } from "react";
import IconeProduto from "./IconeProduto";
import { fmtQtd, fmtData, TIPO_LABEL, TIPO_SINAL, TIPO_BADGE } from "./format";

const TIPOS = ["entrada", "venda", "consumo", "transferencia", "contagem"];
const LOCAIS = [
  { v: "todos", label: "Todos" },
  { v: "freezer", label: "🧊 Freezer" },
  { v: "camara_fria", label: "❄️ Câmara fria" },
];
const LOCAL_LABEL = { freezer: "Freezer", camara_fria: "Câmara" };
const COR_QTD = {
  entrada: "text-emerald-400", transferencia: "text-roxo-400",
  contagem: "text-sky-400", venda: "text-red-400", consumo: "text-red-400",
};

// Colunas de largura fixa: é o que mantém tipo, quantidade e data na mesma
// linha vertical em todas as linhas, seja qual for o tamanho do nome.
const COLUNAS = "grid items-center gap-x-3 grid-cols-[40px_minmax(0,1fr)_auto] sm:gap-x-4 sm:grid-cols-[40px_minmax(0,1fr)_104px_72px_96px_88px]";

// Agrupa em um único item de "lote" as linhas de uma mesma contagem —
// insertsMovs (index.jsx) grava todas com o mesmo `criado_em` e `local`,
// então elas sempre aparecem consecutivas na lista (já vem ordenada por
// criado_em desc do Supabase). Compacta pra não ocupar uma linha inteira
// por produto contado de uma vez só.
function agruparContagens(movs) {
  const grupos = [];
  for (const m of movs) {
    if (m.tipo === "contagem") {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo?.lote && ultimo.criado_em === m.criado_em && ultimo.local === m.local) {
        ultimo.itens.push(m);
        continue;
      }
      grupos.push({ lote: true, id: `lote-${m.criado_em}-${m.local}`, criado_em: m.criado_em, local: m.local, itens: [m] });
      continue;
    }
    grupos.push(m);
  }
  return grupos;
}

/**
 * Aba "📋 Histórico": filtro por local (freezer/câmara fria) + filtro por
 * tipo de movimentação (multi-seleção, ex: entrada e venda juntos) sobre a
 * lista cronológica (mais recente primeiro) de tudo que já foi registrado.
 * Independente do toggle de local da aba "Estoque" — o histórico sempre
 * mostra tudo por padrão, filtrando só quando o usuário pede.
 *
 * @param {object[]} movs - todas as movimentações (sem filtro)
 */
export default function AbaHistorico({ movs }) {
  const [filtroLocal, setFiltroLocal] = useState("todos");
  const [tiposAtivos, setTiposAtivos] = useState(new Set()); // vazio = todos os tipos

  function toggleTipo(t) {
    setTiposAtivos(prev => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t); else next.add(t);
      return next;
    });
  }

  // Transferência aparece no histórico dos dois locais (mexe nos dois
  // estoques); os demais tipos só aparecem no histórico do local em que
  // aconteceram.
  const movsFiltradas = movs.filter(m => {
    const passaLocal = filtroLocal === "todos" || m.local === filtroLocal || m.tipo === "transferencia";
    const passaTipo = tiposAtivos.size === 0 || tiposAtivos.has(m.tipo);
    return passaLocal && passaTipo;
  });

  const grupos = agruparContagens(movsFiltradas);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-6 pt-3 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
        {LOCAIS.map(l => (
          <button key={l.v} onClick={() => setFiltroLocal(l.v)}
            className={`px-3.5 py-2 sm:px-3 sm:py-1 rounded-full text-xs border transition-all whitespace-nowrap shrink-0
              ${filtroLocal === l.v
                ? "border-roxo-700 bg-roxo-700/13 text-roxo-400"
                : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
            {l.label}
          </button>
        ))}
      </div>

      <div className="px-4 md:px-6 pt-2 pb-2 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
        <button onClick={() => setTiposAtivos(new Set())}
          className={`px-3.5 py-2 sm:px-3 sm:py-1 rounded-full text-xs border transition-all whitespace-nowrap shrink-0
            ${tiposAtivos.size === 0
              ? "border-roxo-700 bg-roxo-700/13 text-roxo-400"
              : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
          Todos
        </button>
        {TIPOS.map(t => (
          <button key={t} onClick={() => toggleTipo(t)}
            className={`px-3.5 py-2 sm:px-3 sm:py-1 rounded-full text-xs border transition-all whitespace-nowrap shrink-0
              ${tiposAtivos.has(t)
                ? "border-roxo-700 bg-roxo-700/13 text-roxo-400"
                : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
            {TIPO_LABEL[t]}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-6 pt-2 pb-5">
        {grupos.length === 0 ? (
          <div className="text-center text-cinza-350 text-sm py-10">Nenhuma movimentação</div>
        ) : (
          <div className="bg-cinza-900 border border-cinza-800 rounded-2xl overflow-hidden">
            <div className={`hidden sm:grid ${COLUNAS} px-4 py-2.5 text-xs text-cinza-300 border-b border-cinza-800`}>
              <span className="col-span-2">Sabor</span>
              <span>Tipo</span>
              <span>Local</span>
              <span className="text-right">Quantidade</span>
              <span className="text-right">Data</span>
            </div>
            {grupos.map((g, i) => {
              const borda = i < grupos.length - 1 ? "border-b border-cinza-850" : "";

              const lote = g.lote;
              const localLabel = g.tipo === "transferencia" ? "P/ freezer" : LOCAL_LABEL[g.local] || "";
              const tipo = lote ? "contagem" : g.tipo;
              const detalhe = lote ? null : [g.pessoa, g.observacao].filter(Boolean).join(" · ");

              return (
                <div key={g.id} className={`px-3 sm:px-4 py-3.5 ${borda}`}>
                  <div className={COLUNAS}>
                    <span className="flex justify-center">
                      {lote ? <span className="text-2xl leading-none">📋</span>
                        : <IconeProduto p={g.produto} className="w-10 h-10 text-[32px]" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-cinza-50 truncate">
                        {lote ? "Contagem de estoque" : g.produto?.nome || "—"}
                      </div>
                      {detalhe && <div className="text-xs text-cinza-200 truncate mt-0.5">{detalhe}</div>}
                      <div className="sm:hidden text-xs text-cinza-300 truncate mt-0.5">
                        {TIPO_LABEL[tipo]}{g.tipo !== "transferencia" && ` · ${localLabel}`}
                      </div>
                    </div>
                    <span className={`hidden sm:block justify-self-start text-xs px-2 py-0.5 rounded-full font-medium ${TIPO_BADGE[tipo]}`}>
                      {TIPO_LABEL[tipo]}
                    </span>
                    <span className="hidden sm:block text-xs text-cinza-200 whitespace-nowrap">{localLabel}</span>
                    <div className="text-right whitespace-nowrap tabular-nums">
                      <div className={`text-sm font-semibold ${COR_QTD[tipo]}`}>
                        {lote ? `${g.itens.length} ${g.itens.length === 1 ? "sabor" : "sabores"}`
                          : <>{TIPO_SINAL[g.tipo]}{fmtQtd(g.quantidade, g.produto?.unidade || "")}</>}
                      </div>
                      <div className="sm:hidden text-xs text-cinza-300 mt-0.5">{fmtData(g.criado_em)}</div>
                    </div>
                    <span className="hidden sm:block text-right text-xs text-cinza-300 whitespace-nowrap tabular-nums">
                      {fmtData(g.criado_em)}
                    </span>
                  </div>
                  {lote && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5 pl-[52px] sm:pl-14">
                      {g.itens.map(m => (
                        <span key={m.id}
                          className="text-xs bg-cinza-850 border border-cinza-700 rounded-md px-2 py-0.5 text-cinza-200">
                          {m.produto?.nome || "—"}: {fmtQtd(m.quantidade, m.produto?.unidade || "")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
