import { useEffect, useState } from "react";

const ALTURAS = [40, 75, 100, 60, 85, 50, 70, 95, 55, 80, 45, 65];
const tempo = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// Conta desde que o microfone abriu: antes disso nada está sendo ouvido.
function Cronometro() {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const inicio = Date.now();
    const relogio = setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 250);
    return () => clearInterval(relogio);
  }, []);
  return <span className="tabular-nums text-sm text-cinza-50">{tempo(segundos)}</span>;
}

/**
 * O que aparece no lugar do campo de texto enquanto se fala: tempo, barras que
 * reagem à voz e o texto reconhecido.
 *
 * @param {object} fala - o que devolve `useFala`
 */
export default function PainelFala({ fala }) {
  const { fase, texto, ouvindo, falando, aoVivo } = fala;
  const travado = fase === "travado";
  const situacao = fase === "arrumando" ? "Arrumando..." : fase === "processando" ? "Transcrevendo..." : ouvindo ? null : "Abrindo o microfone...";

  return (
    <div className="px-2 py-1 flex flex-col justify-center min-h-[48px]">
      {texto && <div className="px-2 pt-1.5 max-h-24 overflow-y-auto flex flex-col-reverse"><p className="text-[16px] leading-snug text-cinza-50 break-words">{texto}</p></div>}
      {!aoVivo && !situacao && <p className="px-2 pt-1.5 text-xs text-cinza-200">Gravando. O texto aparece quando você parar.</p>}
      <div className="flex items-center gap-2.5 h-10">
        {travado ? (
          <button type="button" onClick={fala.cancelar} aria-label="Descartar gravação"
            className="w-10 h-10 shrink-0 flex items-center justify-center rounded-full text-cinza-200 hover:text-red-400 transition-colors">
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" /></svg>
          </button>
        ) : (
          <span className={`ml-3 w-2.5 h-2.5 shrink-0 rounded-full bg-red-500 ${fase === "processando" || fase === "arrumando" ? "hidden" : ouvindo ? "motion-safe:animate-pulse" : "opacity-40"}`} />
        )}
        {situacao ? <span className={`text-sm text-cinza-200 ${fase === "arrumando" || fase === "processando" ? "ml-2 motion-safe:animate-pulse" : ""}`}>{situacao}</span> : <Cronometro />}

        {!situacao && travado && (
          <div aria-hidden="true" className="flex-1 min-w-0 h-5 flex items-center gap-[3px] overflow-hidden">
            {ALTURAS.map((a, i) => (
              <span key={i} className={`w-[3px] shrink-0 rounded-full bg-roxo-400 transition-all duration-150 ${falando ? "motion-safe:animate-pulse" : "opacity-50"}`}
                style={{ height: falando ? `${a}%` : "18%", animationDelay: `${i * 70}ms`, animationDuration: "700ms" }} />
            ))}
          </div>
        )}
        {fase === "segurando" && (
          <span className="flex-1 min-w-0 text-right pr-6 text-sm text-cinza-200 truncate"
            style={{ transform: "translateX(calc(var(--fala-x, 0px) * 0.5))", opacity: "var(--fala-some, 1)" }}>
            ‹ deslize para cancelar
          </span>
        )}
        {travado && (
          // Para e deixa o texto no campo; quem envia é o botão roxo.
          <button type="button" onClick={() => fala.concluir("revisar")} aria-label="Parar"
            className="ml-auto shrink-0 w-10 h-10 flex items-center justify-center rounded-full">
            <span className="w-8 h-8 flex items-center justify-center rounded-full bg-cinza-700 hover:bg-cinza-600 transition-colors">
              <span className="w-3 h-3 rounded-[3px] bg-cinza-50" />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
