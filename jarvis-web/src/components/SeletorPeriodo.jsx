/**
 * Troca de período: setas para o vizinho e a lista completa ao tocar no nome.
 * O select é o nativo do aparelho, invisível por cima do rótulo.
 *
 * @param {string[]} opcoes - em ordem crescente
 * @param {string} valor
 * @param {(v: string) => void} onChange
 * @param {(v: string) => string} rotulo
 */
export default function SeletorPeriodo({ opcoes, valor, onChange, rotulo }) {
  const i = opcoes.indexOf(valor);
  const seta = (passo, texto, desenho) => (
    <button onClick={() => onChange(opcoes[i + passo])} disabled={!opcoes[i + passo]} aria-label={texto}
      className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl text-cinza-100 hover:bg-cinza-800 disabled:opacity-25 transition-colors">
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={desenho} /></svg>
    </button>
  );
  return (
    <div className="flex items-center w-full sm:w-72 bg-cinza-900 border border-cinza-800 rounded-2xl p-0.5">
      {seta(-1, "Período anterior", "m14.5 6-6 6 6 6")}
      <div className="relative flex-1 min-w-0 self-stretch flex items-center justify-center gap-1 text-center text-sm font-semibold text-cinza-50">
        {valor && rotulo(valor)} <span className="text-cinza-300 text-xs">▾</span>
        <select value={valor} onChange={e => onChange(e.target.value)} aria-label="Escolher período"
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer bg-cinza-900 text-cinza-50">
          {[...opcoes].reverse().map(o => <option key={o} value={o}>{rotulo(o)}</option>)}
        </select>
      </div>
      {seta(1, "Próximo período", "m9.5 6 6 6-6 6")}
    </div>
  );
}
