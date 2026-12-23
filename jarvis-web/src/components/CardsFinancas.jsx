import { fmt } from "../lib/financas";

/**
 * Quatro números do período, iguais em Lançamentos e Financeiro.
 *
 * @param {object} resumo - saída de `resumir` (lib/financas.js)
 */
export default function CardsFinancas({ resumo: r }) {
  const cards = [
    { label: "Ganhos", sub: "tudo que entrou", valor: r.ganhos, cor: "text-emerald-400" },
    { label: "Gastos da conta", sub: "tudo fora da fatura", valor: r.conta, cor: "text-violet-400" },
    { label: "Fatura", sub: "Mercado Pago", valor: r.fatura, cor: "text-yellow-400" },
    { label: "Saldo da conta", sub: "ganhos − gastos da conta", valor: r.saldoConta, cor: r.saldoConta >= 0 ? "text-emerald-400" : "text-red-400" },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
      {cards.map(c => (
        <div key={c.label} className="bg-cinza-900 border border-cinza-800 rounded-2xl p-3 sm:p-4 min-w-0">
          <div className="text-xs font-medium text-cinza-100">{c.label}</div>
          <div className={`text-base sm:text-xl font-semibold tabular-nums mt-1.5 ${c.cor}`}>{fmt(c.valor)}</div>
          <div className="text-[11px] text-cinza-300 mt-1 leading-tight">{c.sub}</div>
        </div>
      ))}
    </div>
  );
}
