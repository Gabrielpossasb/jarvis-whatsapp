import { corDaCategoria } from "../lib/financas";

const semCategoria = c => !c || c === "Outros";

/**
 * Botão pequeno que abre a janela de categoria. Sem categoria, ou em "Outros",
 * vira um convite para dizer o que foi.
 *
 * @param {string} categoria
 * @param {string} [rotulo] - nome abreviado
 * @param {string} nome - do lançamento, para leitores de tela
 * @param {boolean} [soBotao] - a categoria já está escrita em outro lugar
 * @param {boolean} [cheia] - com fundo colorido, como na lista de Lançamentos
 * @param {() => void} onAbrir
 */
export default function EtiquetaCategoria({ categoria, rotulo, nome, soBotao, cheia, onAbrir }) {
  const cor = corDaCategoria(categoria), falta = semCategoria(categoria);
  return (
    // O ::after aumenta a área do toque sem aumentar o desenho.
    <button type="button" onClick={onAbrir} aria-label={`Mudar categoria de ${nome}, agora ${categoria || "sem categoria"}`}
      className={`relative z-10 inline-flex items-center gap-1 max-w-full justify-self-start align-bottom rounded-md hover:opacity-70 transition-opacity after:absolute after:-inset-x-1.5 after:-inset-y-2.5 ${cheia ? "text-[11px] px-2 py-1" : "text-xs"}`}
      style={{ color: cor, background: cheia ? `${cor}20` : undefined }}>
      {!soBotao && <span className="truncate">{rotulo || categoria || "Sem categoria"}</span>}
      {falta
        ? <span className="shrink-0 px-1.5 rounded bg-amber-500/15 text-amber-400 text-[11px] leading-[18px]">o que foi?</span>
        : <svg viewBox="0 0 24 24" className="w-3 h-3 shrink-0 text-cinza-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /></svg>}
    </button>
  );
}
