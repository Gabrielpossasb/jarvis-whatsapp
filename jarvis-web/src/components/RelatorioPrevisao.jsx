import { contaDe, corDaCategoria, ehGanho, fmt, somar } from "../lib/financas";
import { nomePeriodo } from "../lib/periodo";
import { economiaDoCorte, ehPagamentoDeFatura, lerParcela, metasDoMes, separarPorCategoria } from "../lib/previsao";
import EtiquetaCategoria from "./EtiquetaCategoria";
import MetasDoMes from "./MetasDoMes";

function Linha({ nome, detalhe, categoria, semCategoria, conta, valor, lancado, onAbrir, onCategoria }) {
  const depois = [conta, lancado && "já lançado"].filter(Boolean);
  return (
    <div className={`relative flex items-center gap-3 px-4 py-3 border-t border-cinza-850 ${onAbrir ? "hover:bg-cinza-850 transition-colors" : ""}`}>
      {/* Cobre a linha por baixo da etiqueta: um botão não pode ficar dentro de outro. */}
      {onAbrir && <button type="button" onClick={onAbrir} aria-label={`Abrir ${nome}`} className="absolute inset-0" />}
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-cinza-100 break-words">
          {nome}{detalhe && <span className="text-xs font-normal text-cinza-300 whitespace-nowrap"> · {detalhe}</span>}
        </div>
        <div className="text-xs leading-[18px] text-cinza-300 mt-0.5">
          {onCategoria ? <EtiquetaCategoria categoria={categoria} nome={nome} soBotao={semCategoria} onAbrir={onCategoria} />
            : !semCategoria && <span style={{ color: corDaCategoria(categoria) }}>{categoria || "Sem categoria"}</span>}
          {depois.map((d, i) => <span key={d} className={d === "já lançado" ? "text-emerald-400" : ""}>{(i > 0 || onCategoria || !semCategoria) && " · "}{d}</span>)}
        </div>
      </div>
      <span className="shrink-0 text-sm font-semibold text-cinza-50 tabular-nums">{fmt(valor)}</span>
      {onAbrir && <span aria-hidden="true" className="-ml-1 text-cinza-300">›</span>}
    </div>
  );
}

function Grupo({ titulo, linhas, onAdicionar, porCategoria }) {
  if (!linhas.length && !onAdicionar) return null;
  return (
    <div className="bg-cinza-900 border border-cinza-800 rounded-2xl overflow-hidden">
      <div className="flex justify-between gap-3 px-4 py-3 text-sm font-semibold text-cinza-50">
        <span>{titulo}</span><span className="tabular-nums">{fmt(somar(linhas))}</span>
      </div>
      {!porCategoria ? linhas.map(l => <Linha key={l.id} {...l} />) : separarPorCategoria(linhas).map(g => (
        <section key={g.categoria}>
          <div className="flex justify-between gap-3 px-4 py-2 border-t border-cinza-800 bg-cinza-850/60 text-xs font-semibold">
            <span style={{ color: corDaCategoria(g.categoria) }}>{g.categoria || "Sem categoria"}</span>
            <span className="text-cinza-200 tabular-nums">{fmt(g.total)}</span>
          </div>
          {g.itens.map(l => <Linha key={l.id} {...l} semCategoria />)}
        </section>
      ))}
      {onAdicionar && <button onClick={onAdicionar} className="w-full text-left px-4 py-3 border-t border-cinza-850 text-sm text-roxo-400 hover:bg-cinza-850">+ Adicionar</button>}
    </div>
  );
}

const daPrevista = (edicao, categorizar) => c => ({
  onCategoria: () => categorizar.abrirConta(c),
  id: c.id, nome: c.nome, valor: c.valor, categoria: c.categoria, conta: c.meio_pagamento,
  detalhe: c.tipo === "parcela" ? `${c.numero} de ${c.total}`
    : [c.dia && `dia ${Number(c.dia)}`, c.planejada?.dividido_com?.length > 0 && `÷ ${c.planejada.dividido_com.length + 1}`].filter(Boolean).join(" · "),
  // Parcela já foi contratada: não dá para editar nem cortar.
  onAbrir: edicao && c.tipo !== "parcela" ? () => edicao.abrir(c) : undefined,
});
const doLancado = categorizar => g => {
  const p = lerParcela(g);
  return { id: g.id, nome: p ? p.nome : g.descricao, detalhe: p ? `${p.numero} de ${p.total}` : g.data, valor: g.valor, categoria: g.categoria, conta: contaDe(g), lancado: true, onCategoria: () => categorizar.abrirGasto(g) };
};
const maiorPrimeiro = (a, b) => b.valor - a.valor;

/** O que ainda falta cair no mês atual, separado do que já foi gasto. */
export function FaltaCair({ previsao, gasto, dadosAte, edicao, categorizar }) {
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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
        <Grupo titulo="Ainda deve cair este mês" linhas={previsao.contas.map(daPrevista(edicao, categorizar))} />
        <MetasDoMes {...metasDoMes(previsao)} edicao={edicao} />
      </div>
    </div>
  );
}

/**
 * Relatório de um mês que ainda não chegou.
 *
 * @param {string} periodo
 * @param {object} previsao - saída de `preverMes` (lib/previsao.js)
 * @param {object|null} edicao - ações de `PrevisaoEditavel`, ou null para só leitura
 * @param {object} categorizar - o que devolve `useCategoria`
 */
export default function RelatorioPrevisao({ periodo, previsao: p, edicao, categorizar }) {
  const gastos = p.lancados.filter(g => !ehGanho(g) && !ehPagamentoDeFatura(g));
  const juntar = (tipo, filtro) => [...p.contas.filter(c => c.tipo === tipo).map(daPrevista(edicao, categorizar)), ...gastos.filter(filtro).map(doLancado(categorizar))].sort(maiorPrimeiro);
  const fixas = juntar("fixa", g => !lerParcela(g) && g.tipo === "fixa");
  const parcelas = juntar("parcela", lerParcela);
  const compras = gastos.filter(g => !lerParcela(g) && g.tipo !== "fixa").map(doLancado(categorizar)).sort(maiorPrimeiro);
  const media = p.mesesDaMedia === 1 ? "conta do último mês fechado" : `média de ${p.mesesDaMedia} meses fechados`;
  const temGanhos = p.ganhosPlanejados.length > 0, temOrcamento = p.orcamentos.length > 0;
  const estimados = [!temGanhos && "Ganhos", !temOrcamento && "dia a dia"].filter(Boolean).join(" e ");
  const origem = !estimados ? "Ganhos e dia a dia são os que você planejou."
    : `${estimados[0].toUpperCase()}${estimados.slice(1)}: estimativa pela ${media}.`;
  const cortes = edicao?.cortes || [];

  if (!edicao && !p.certo && !p.mesesDaMedia && !gastos.length) {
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
        {(p.mesesDaMedia > 0 || temGanhos) && (
          <div className="bg-cinza-900 border border-dashed border-cinza-700 rounded-2xl p-4 sm:p-5">
            <div className="text-xs text-cinza-200">{temGanhos ? "Se tudo sair como o planejado" : temOrcamento ? "Ganhando como nos últimos meses" : "Se o mês for parecido com os últimos"}, {p.sobra < 0 ? "faltam" : "sobram"}</div>
            <div className={`text-2xl font-semibold tabular-nums mt-1.5 ${p.sobra < 0 ? "text-red-400" : "text-emerald-400"}`}>{fmt(Math.abs(p.sobra))}</div>
            <div className="flex flex-col gap-1.5 mt-4 text-sm">
              <div className="flex justify-between text-cinza-200"><span>Ganhos</span><span className="tabular-nums">{fmt(p.ganhos)}</span></div>
              <div className="flex justify-between text-cinza-200"><span>Contas certas</span><span className="tabular-nums">− {fmt(p.certo)}</span></div>
              <div className="flex justify-between text-cinza-200"><span>Compras do dia a dia</span><span className="tabular-nums">− {fmt(p.diaADia)}</span></div>
            </div>
            <div className="text-[11px] text-cinza-300 mt-3">{origem}</div>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className="flex flex-col gap-4">
          <Grupo titulo="Ganhos planejados" linhas={p.ganhosPlanejados.map(daPrevista(edicao, categorizar))} onAdicionar={edicao && (() => edicao.nova("ganho"))} />
          <Grupo titulo="Contas fixas" linhas={fixas} onAdicionar={edicao && (() => edicao.nova("fixa"))} />
          <Grupo titulo="Compras já lançadas neste mês" linhas={compras} />
        </div>
        <div className="flex flex-col gap-4">
          <MetasDoMes {...metasDoMes(p)} edicao={edicao} />
          <Grupo titulo="Parcelas" linhas={parcelas} porCategoria />
        </div>
      </div>
      {cortes.length > 0 && (
        <div className="bg-cinza-900 border border-cinza-800 rounded-2xl p-4">
          <div className="text-sm text-cinza-50">Você já cortou <b className="text-emerald-400 tabular-nums">{fmt(somar(cortes.map(c => ({ valor: economiaDoCorte(c) }))))}</b> por mês</div>
          <div className="flex flex-wrap gap-2 mt-3">
            {cortes.map(c => (
              <button key={c.id} onClick={() => edicao.abrir({ planejada: c })} className="px-3 py-2 rounded-xl border border-cinza-700 text-sm text-cinza-100 hover:border-cinza-600">
                {c.nome} <span className="text-cinza-300 tabular-nums">{fmt(economiaDoCorte(c))}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-cinza-300">
        A previsão repete os lançamentos marcados como Fixa e as parcelas que faltam{edicao ? ", junto com o que você planejou. Toque numa conta para mudar, dividir ou cortar." : ". Conta que ainda não apareceu num extrato não entra."}
      </p>
    </div>
  );
}
