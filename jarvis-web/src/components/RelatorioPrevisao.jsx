import { contaDe, corDaCategoria, ehGanho, fmt, somar } from "../lib/financas";
import { nomePeriodo } from "../lib/periodo";
import { ehPagamentoDeFatura, lerParcela } from "../lib/previsao";

function Linha({ nome, detalhe, categoria, conta, valor, lancado }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-t border-cinza-850">
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-cinza-100 break-words">
          {nome}{detalhe && <span className="text-xs font-normal text-cinza-300 whitespace-nowrap"> · {detalhe}</span>}
        </div>
        <div className="text-xs text-cinza-300 mt-0.5">
          <span style={{ color: corDaCategoria(categoria) }}>{categoria || "Sem categoria"}</span> · {conta}
          {lancado && <span className="text-emerald-400"> · já lançado</span>}
        </div>
      </div>
      <span className="shrink-0 text-sm font-semibold text-cinza-50 tabular-nums">{fmt(valor)}</span>
    </div>
  );
}

function Grupo({ titulo, linhas }) {
  if (!linhas.length) return null;
  return (
    <div className="bg-cinza-900 border border-cinza-800 rounded-2xl overflow-hidden">
      <div className="flex justify-between gap-3 px-4 py-3 text-sm font-semibold text-cinza-50">
        <span>{titulo}</span><span className="tabular-nums">{fmt(somar(linhas))}</span>
      </div>
      {linhas.map(l => <Linha key={l.id} {...l} />)}
    </div>
  );
}

const daPrevista = c => ({
  id: c.id, nome: c.nome, valor: c.valor, categoria: c.categoria, conta: contaDe(c),
  detalhe: c.tipo === "parcela" ? `${c.numero} de ${c.total}` : c.dia && `dia ${Number(c.dia)}`,
});
const doLancado = g => {
  const p = lerParcela(g);
  return { id: g.id, nome: p ? p.nome : g.descricao, detalhe: p ? `${p.numero} de ${p.total}` : g.data, valor: g.valor, categoria: g.categoria, conta: contaDe(g), lancado: true };
};
const maiorPrimeiro = (a, b) => b.valor - a.valor;

/** O que ainda falta cair no mês atual, separado do que já foi gasto. */
export function FaltaCair({ previsao, gasto, dadosAte }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-cinza-900 border border-cinza-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {[["Já lançado", gasto, dadosAte && `lançamentos até ${dadosAte}`], ["Ainda deve cair", previsao.falta, "contas fixas e parcelas"], ["Total do mês, sem compras novas", gasto + previsao.falta]].map(([t, v, sub]) => (
          <div key={t} className="flex sm:block justify-between items-baseline gap-3">
            <div className="text-xs text-cinza-200">{t}{sub && <span className="block text-[11px] text-cinza-300">{sub}</span>}</div>
            <div className="text-base sm:text-lg font-semibold text-cinza-50 tabular-nums sm:mt-1">{fmt(v)}</div>
          </div>
        ))}
      </div>
      <Grupo titulo="Ainda deve cair este mês" linhas={previsao.contas.map(daPrevista)} />
    </div>
  );
}

/**
 * Relatório de um mês que ainda não chegou.
 *
 * @param {string} periodo
 * @param {object} previsao - saída de `preverMes` (lib/previsao.js)
 */
export default function RelatorioPrevisao({ periodo, previsao: p }) {
  const gastos = p.lancados.filter(g => !ehGanho(g) && !ehPagamentoDeFatura(g));
  const juntar = (tipo, filtro) => [...p.contas.filter(c => c.tipo === tipo).map(daPrevista), ...gastos.filter(filtro).map(doLancado)].sort(maiorPrimeiro);
  const fixas = juntar("fixa", g => !lerParcela(g) && g.tipo === "fixa");
  const parcelas = juntar("parcela", lerParcela);
  const compras = gastos.filter(g => !lerParcela(g) && g.tipo !== "fixa").map(doLancado).sort(maiorPrimeiro);
  const media = p.mesesDaMedia === 1 ? "como no último mês fechado" : `média de ${p.mesesDaMedia} meses fechados`;

  if (!p.certo && !p.mesesDaMedia && !gastos.length) {
    return <div className="text-center text-cinza-300 py-10 text-sm">Ainda não há lançamentos para prever {nomePeriodo(periodo)}.</div>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-cinza-900 border border-cinza-800 rounded-2xl p-4 sm:p-5">
          <div className="text-xs text-cinza-200">Contas que já são certas</div>
          <div className="text-2xl font-semibold text-cinza-50 tabular-nums mt-1.5">{fmt(p.certo)}</div>
          <div className="flex flex-col gap-1.5 mt-4 text-sm">
            <div className="flex justify-between text-cinza-200"><span>Contas fixas</span><span className="tabular-nums">{fmt(p.fixas)}</span></div>
            <div className="flex justify-between text-cinza-200"><span>Parcelas</span><span className="tabular-nums">{fmt(p.parcelas)}</span></div>
          </div>
        </div>
        {p.mesesDaMedia > 0 && (
          <div className="bg-cinza-900 border border-dashed border-cinza-700 rounded-2xl p-4 sm:p-5">
            <div className="text-xs text-cinza-200">Se o mês for parecido com os últimos, {p.sobra < 0 ? "faltam" : "sobram"}</div>
            <div className={`text-2xl font-semibold tabular-nums mt-1.5 ${p.sobra < 0 ? "text-red-400" : "text-emerald-400"}`}>{fmt(Math.abs(p.sobra))}</div>
            <div className="flex flex-col gap-1.5 mt-4 text-sm">
              <div className="flex justify-between text-cinza-200"><span>Ganhos</span><span className="tabular-nums">{fmt(p.ganhos)}</span></div>
              <div className="flex justify-between text-cinza-200"><span>Contas certas</span><span className="tabular-nums">− {fmt(p.certo)}</span></div>
              <div className="flex justify-between text-cinza-200"><span>Compras do dia a dia</span><span className="tabular-nums">− {fmt(p.diaADia)}</span></div>
            </div>
            <div className="text-[11px] text-cinza-300 mt-3">Ganhos e dia a dia são estimativa: {media}.</div>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <Grupo titulo="Contas fixas" linhas={fixas} />
        <Grupo titulo="Parcelas" linhas={parcelas} />
      </div>
      <Grupo titulo="Compras já lançadas neste mês" linhas={compras} />
      <p className="text-xs text-cinza-300">
        A previsão repete os lançamentos marcados como Fixa e as parcelas que faltam. Conta que ainda não apareceu num extrato não entra.
        Se algo não vai se repetir, troque o tipo para Variável em Lançamentos.
      </p>
    </div>
  );
}
