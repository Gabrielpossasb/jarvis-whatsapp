import { useEffect, useRef } from "react";
import { nomePeriodo } from "../lib/periodo";
import { statusDoPeriodo } from "../lib/previsao";

const STATUS = {
  concluido: { texto: "Concluído", cor: "text-cinza-300" },
  atual: { texto: "Atual", cor: "text-emerald-400" },
  previsao: { texto: "Previsão", cor: "text-roxo-400" },
};

/**
 * Meses em ordem: concluídos, o atual e as previsões. O status vem da data de
 * hoje, então na virada do mês tudo anda sozinho.
 *
 * @param {{periodo: string, valor: string}[]} meses - em ordem crescente
 * @param {string} atual
 * @param {string} selecionado
 * @param {(p: string) => void} onChange
 */
export default function LinhaDoTempo({ meses, atual, selecionado, onChange }) {
  const faixa = useRef(null);

  // Rola só a faixa: scrollIntoView também moveria a página no celular.
  useEffect(() => {
    const el = faixa.current?.querySelector("[aria-pressed=true]");
    if (el) faixa.current.scrollLeft = el.offsetLeft - (faixa.current.clientWidth - el.offsetWidth) / 2;
  }, [selecionado, meses.length]);

  return (
    <div ref={faixa} className="relative flex gap-2 overflow-x-auto pb-2">
      {meses.map(({ periodo, valor }) => {
        const status = statusDoPeriodo(periodo, atual), { texto, cor } = STATUS[status];
        const [mes, ano] = nomePeriodo(periodo).split(" ");
        return (
          <button key={periodo} onClick={() => onChange(periodo)} aria-pressed={periodo === selecionado}
            aria-label={`${mes} de ${ano}, ${texto.toLowerCase()}, ${valor}`}
            className={`shrink-0 w-32 text-left px-3.5 py-3 rounded-2xl border bg-cinza-900 transition-colors
              ${status === "previsao" ? "border-dashed" : ""}
              ${periodo === selecionado ? "border-roxo-700 bg-roxo-700/13" : "border-cinza-700 hover:border-cinza-600"}`}>
            <div className="text-sm font-semibold text-cinza-50">{mes} <span className="text-xs font-normal text-cinza-300">{ano.slice(2)}</span></div>
            <div className={`text-xs mt-0.5 ${cor}`}>{texto}</div>
            <div className="text-xs text-cinza-200 tabular-nums mt-1.5">{valor}</div>
          </button>
        );
      })}
    </div>
  );
}
