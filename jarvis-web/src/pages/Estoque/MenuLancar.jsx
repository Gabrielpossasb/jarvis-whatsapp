import { useState, useEffect, useRef } from "react";

/**
 * Botão "＋ Lançar" do header: abre a lista de operações que não são venda.
 *
 * @param {{icone: string, rotulo: string, onClick: () => void}[]} opcoes
 */
export default function MenuLancar({ opcoes }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = e => { if (!ref.current?.contains(e.target)) setAberto(false); };
    const esc = e => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberto]);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setAberto(v => !v)} aria-expanded={aberto}
        className="text-sm sm:text-xs font-semibold px-3.5 py-2 rounded-xl bg-cinza-850 border border-cinza-700 text-cinza-50 hover:border-roxo-700 transition-colors whitespace-nowrap">
        ＋ Lançar <span className="text-cinza-300">▾</span>
      </button>
      {aberto && (
        <div className="absolute right-0 top-full mt-2 w-60 z-50 bg-cinza-900 border border-cinza-700 rounded-2xl p-1.5 shadow-2xl">
          {opcoes.map(o => (
            <button key={o.rotulo} onClick={() => { setAberto(false); o.onClick(); }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm text-cinza-50 text-left hover:bg-cinza-800 transition-colors">
              <span className="w-5 text-center">{o.icone}</span>{o.rotulo}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
