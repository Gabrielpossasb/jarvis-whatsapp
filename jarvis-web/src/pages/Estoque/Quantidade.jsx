import { useState } from "react";
import { lerValor } from "../../lib/previsao";

const BOTAO = "w-9 h-9 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg border border-cinza-700 text-cinza-200 hover:border-cinza-500 hover:text-cinza-50 disabled:opacity-30 transition-colors text-base sm:text-sm font-bold";

/**
 * − número + do lote. O número também aceita digitar, para 15 kg não virarem
 * 15 toques. Campo vazio só vira zero ao sair dele: zero tira o sabor da lista,
 * e a linha sumiria no meio da digitação.
 *
 * @param {string} nome - sabor, para leitores de tela
 * @param {number} valor
 * @param {(n: number) => void} onChange
 */
export default function Quantidade({ nome, valor, onChange }) {
  const [texto, setTexto] = useState(null); // null = fora de edição

  function digitar(t) {
    setTexto(t);
    const n = lerValor(t);
    if (n > 0) onChange(n);
  }

  function sair() {
    if (texto !== null && !(lerValor(texto) > 0)) onChange(0);
    setTexto(null);
  }

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button onClick={() => onChange(Math.max(0, valor - 1))} disabled={!valor} aria-label={`Menos ${nome}`} className={BOTAO}>−</button>
      <input inputMode="decimal" aria-label={`Quantidade de ${nome}`} placeholder="0"
        value={texto ?? (valor ? String(valor).replace(".", ",") : "")}
        onFocus={e => { setTexto(e.target.value); e.target.select(); }}
        onChange={e => digitar(e.target.value)} onBlur={sair}
        className="w-12 h-9 sm:h-7 text-center bg-cinza-850 border border-cinza-700 rounded-lg font-semibold tabular-nums text-cinza-50 placeholder-cinza-350 outline-none focus:border-roxo-700" />
      <button onClick={() => onChange(valor + 1)} aria-label={`Mais ${nome}`} className={BOTAO}>+</button>
    </div>
  );
}
