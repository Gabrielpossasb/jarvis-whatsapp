import { useState } from "react";
import Modal from "./Modal";
import { corDaCategoria, iconeConta } from "../lib/financas";

const alternar = (lista, v) => (lista.includes(v) ? lista.filter(x => x !== v) : [...lista, v]);

function Grupo({ titulo, opcoes, ativos, onAlternar, enfeite }) {
  return (
    <div>
      <div className="text-xs text-cinza-200 mb-2.5">{titulo}</div>
      <div className="flex flex-wrap gap-2">
        {opcoes.map(o => (
          <button key={o} onClick={() => onAlternar(o)} aria-pressed={ativos.includes(o)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm border transition-colors
              ${ativos.includes(o) ? "border-roxo-700 bg-roxo-700/13 text-roxo-400" : "border-cinza-700 text-cinza-100 hover:border-cinza-600"}`}>
            {enfeite?.(o)}{o}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Filtros de Lançamentos: tudo/gastos/ganhos e busca à mão, o resto dentro de
 * uma janela. O que está ligado aparece como etiqueta removível, para uma lista
 * vazia nunca parecer falta de dado.
 *
 * @param {{natureza: string, busca: string, tipos: string[], contas: string[], categorias: string[]}} filtro
 * @param {(f: object) => void} onChange
 * @param {string[]} contas - contas existentes no mês
 * @param {string[]} categorias - categorias existentes no mês
 * @param {number} total - quantos lançamentos passam no filtro
 */
export default function FiltroLancamentos({ filtro, onChange, contas, categorias, total }) {
  const [aberto, setAberto] = useState(false);
  const mudar = m => onChange({ ...filtro, ...m });
  const etiquetas = ["tipos", "contas", "categorias"].flatMap(campo => filtro[campo].map(v => ({ campo, v })));
  const limpar = () => mudar({ tipos: [], contas: [], categorias: [] });
  // Um filtro ligado em outro mês continua na lista, senão não daria para desligar.
  const juntar = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x.localeCompare(y, "pt-BR"));

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="grid grid-cols-3 p-1 bg-cinza-900 border border-cinza-800 rounded-2xl sm:w-64 shrink-0">
          {["Tudo", "Gastos", "Ganhos"].map(n => (
            <button key={n} onClick={() => mudar({ natureza: n })} aria-pressed={filtro.natureza === n}
              className={`py-2 rounded-xl text-sm font-medium transition-colors ${filtro.natureza === n ? "bg-cinza-800 text-cinza-50" : "text-cinza-200 hover:text-cinza-50"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="flex flex-1 min-w-0 gap-2.5">
          <input type="search" value={filtro.busca} onChange={e => mudar({ busca: e.target.value })} placeholder="Buscar" aria-label="Buscar lançamento"
            className="flex-1 min-w-0 bg-cinza-900 border border-cinza-800 rounded-2xl px-4 py-2.5 text-sm text-cinza-50 placeholder-cinza-300 outline-none focus:border-roxo-700" />
          <button onClick={() => setAberto(true)}
            className={`shrink-0 flex items-center gap-2 px-4 rounded-2xl border text-sm font-medium transition-colors
              ${etiquetas.length ? "border-roxo-700 text-roxo-400" : "border-cinza-800 bg-cinza-900 text-cinza-100 hover:border-cinza-600"}`}>
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M7 12h10M10 17h4" /></svg>
            Filtrar{etiquetas.length > 0 && ` (${etiquetas.length})`}
          </button>
        </div>
      </div>

      {etiquetas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {etiquetas.map(({ campo, v }) => (
            <button key={campo + v} onClick={() => mudar({ [campo]: alternar(filtro[campo], v) })} aria-label={`Remover filtro ${v}`}
              className="flex items-center gap-1.5 px-3 py-2.5 sm:py-1.5 rounded-full text-xs bg-roxo-700/13 text-roxo-400">
              {v} <span aria-hidden="true">✕</span>
            </button>
          ))}
          <button onClick={limpar} className="px-3 py-2.5 sm:py-1.5 text-xs text-cinza-200 hover:text-cinza-50">Limpar</button>
        </div>
      )}

      <Modal open={aberto} onClose={() => setAberto(false)} align="bottom">
        <div className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-md mx-auto flex flex-col max-h-[85dvh]">
          <div className="flex items-center justify-between px-5 py-4 border-b border-cinza-800 shrink-0">
            <span className="text-sm font-semibold text-cinza-50">Filtrar lançamentos</span>
            <button onClick={() => setAberto(false)} aria-label="Fechar" className="p-3 -m-3 text-cinza-200 hover:text-cinza-50 text-xl leading-none">✕</button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5 flex flex-col gap-6">
            <Grupo titulo="Tipo" opcoes={["Fixa", "Variável"]} ativos={filtro.tipos} onAlternar={v => mudar({ tipos: alternar(filtro.tipos, v) })} />
            <Grupo titulo="Conta" opcoes={juntar(contas, filtro.contas)} ativos={filtro.contas}
              onAlternar={v => mudar({ contas: alternar(filtro.contas, v) })} enfeite={c => <span>{iconeConta(c)}</span>} />
            <Grupo titulo="Categoria (pode marcar mais de uma)" opcoes={juntar(categorias, filtro.categorias)} ativos={filtro.categorias}
              onAlternar={v => mudar({ categorias: alternar(filtro.categorias, v) })}
              enfeite={c => <span className="w-2 h-2 rounded-full shrink-0" style={{ background: corDaCategoria(c) }} />} />
          </div>
          <div className="px-5 py-4 border-t border-cinza-800 shrink-0 flex gap-2.5">
            <button onClick={limpar} disabled={!etiquetas.length}
              className="px-4 py-2.5 rounded-xl text-sm border border-cinza-700 text-cinza-200 disabled:opacity-40">Limpar</button>
            <button onClick={() => setAberto(false)}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-roxo-700 hover:bg-roxo-600 text-white">
              Ver {total} {total === 1 ? "lançamento" : "lançamentos"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
