import { useState, useEffect, useMemo } from "react";
import { useHeader } from "../contexts/useHeader";
import SeletorPeriodo from "../components/SeletorPeriodo";
import CardsFinancas from "../components/CardsFinancas";
import LinhaDoTempo from "../components/LinhaDoTempo";
import PrevisaoEditavel from "../components/PrevisaoEditavel";
import RelatorioPrevisao, { FaltaCair } from "../components/RelatorioPrevisao";
import { moverPeriodo } from "../lib/periodo";
import { usePrevisoes } from "../lib/usePrevisoes";
import { useCategoria } from "../lib/useCategoria";
import JanelaCategoria from "../components/JanelaCategoria";
import EtiquetaCategoria from "../components/EtiquetaCategoria";
import { lerParcela, MESES_A_FRENTE, preverMes, statusDoPeriodo } from "../lib/previsao";
import {
  buscarGastos, contaDe, corDaCategoria, ehFixa, ehGanho, fmt, iconeConta, listarPeriodos,
  maisRecentePrimeiro, MESES, nomePeriodo, periodoAtual, periodoDe, resumir, somar,
} from "../lib/financas";

function MiniBar({ valor, total, cor }) {
  const pct = total > 0 ? Math.min((valor / total) * 100, 100) : 0;
  return (
    <div className="w-full bg-cinza-800 rounded-full h-1.5 mt-1">
      <div className="h-1.5 rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: cor }} />
    </div>
  );
}

// ── Relatório Anual ──────────────────────────────────────────────
function RelatorioAnual({ gastos }) {
  const resumo = MESES.map(mes => {
    const r = resumir(gastos.filter(g => g.mes === mes));
    return { mes, fixas: r.fixas, variaveis: r.variaveis, total: r.total, ganhos: r.ganhos, saldo: r.ganhos - r.total };
  });
  const ano = resumir(gastos);
  const totalAnual = ano.total;
  const totalGanhosAnual = ano.ganhos;
  const totalFixas = ano.fixas;
  const totalVariaveis = ano.variaveis;
  const maxTotal = Math.max(...resumo.map(m => Math.max(m.total, m.ganhos)), 1);

  return (
    <div className="flex flex-col gap-6">
      <CardsFinancas resumo={ano} />

      {/* Gráfico de barras anual */}
      <div className="bg-cinza-900 border border-cinza-800 rounded-xl p-5">
        <div className="text-xs text-cinza-350 tracking-wider mb-5">Ganhos e gastos por mês</div>
        <div className="flex items-end gap-1 h-36">
          {resumo.map(({ mes, fixas, variaveis, total, ganhos, saldo }, i) => {
            const altGastos = total > 0 ? (total / maxTotal) * 100 : 0;
            const altGanhos = ganhos > 0 ? (ganhos / maxTotal) * 100 : 0;
            const temDados = total > 0 || ganhos > 0;
            return (
              <div key={mes} className="flex-1 flex flex-col items-center gap-1 group relative">
                {temDados && (
                  <div className={`hidden group-hover:block absolute bottom-full mb-2 ${i < 3 ? "left-0" : i > 8 ? "right-0" : "left-1/2 -translate-x-1/2"} bg-cinza-700 border border-cinza-600 rounded-lg px-3 py-2 text-xs whitespace-nowrap z-10 pointer-events-none`}>
                    <div className="font-semibold text-cinza-50 mb-1">{mes}</div>
                    {ganhos > 0 && <div className="text-emerald-400">Ganhos: {fmt(ganhos)}</div>}
                    <div className="text-orange-400">Fixas: {fmt(fixas)}</div>
                    <div className="text-violet-400">Variáveis: {fmt(variaveis)}</div>
                    <div className={`font-semibold ${saldo >= 0 ? "text-emerald-400" : "text-red-400"}`}>Saldo: {fmt(saldo)}</div>
                  </div>
                )}
                <div className="w-full flex items-end gap-0.5 justify-center" style={{ height: "100px" }}>
                  {ganhos > 0 && (
                    <div className="flex-1 rounded-t bg-emerald-400/60" style={{ height: `${altGanhos}%` }} />
                  )}
                  {total > 0 ? (
                    <div className="flex-1 rounded-t overflow-hidden flex flex-col justify-end" style={{ height: `${altGastos}%` }}>
                      <div className="w-full bg-orange-400/70" style={{ height: `${total > 0 ? (fixas/total)*100 : 0}%` }} />
                      <div className="w-full bg-violet-400/70" style={{ height: `${total > 0 ? (variaveis/total)*100 : 0}%` }} />
                    </div>
                  ) : !ganhos && (
                    <div className="flex-1 h-1 bg-cinza-700 rounded" />
                  )}
                </div>
                <span className="text-[10px] text-cinza-300">{mes.slice(0,3)}</span>
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 mt-3">
          <div className="flex items-center gap-1.5 text-xs text-cinza-350">
            <div className="w-3 h-3 rounded-sm bg-emerald-400/60" /> Ganhos
          </div>
          <div className="flex items-center gap-1.5 text-xs text-cinza-350">
            <div className="w-3 h-3 rounded-sm bg-orange-400/70" /> Fixas
          </div>
          <div className="flex items-center gap-1.5 text-xs text-cinza-350">
            <div className="w-3 h-3 rounded-sm bg-violet-400/70" /> Variáveis
          </div>
        </div>
      </div>

      {/* Tabela resumo anual */}
      {/* No celular as cinco colunas não cabem: vira lista, só com os meses que têm lançamento. */}
      <div className="sm:hidden bg-cinza-900 border border-cinza-800 rounded-xl overflow-hidden">
        {[...resumo.filter(m => m.total > 0 || m.ganhos > 0),
          { mes: "Total do ano", ganhos: totalGanhosAnual, fixas: totalFixas, variaveis: totalVariaveis, saldo: totalGanhosAnual - totalAnual }].map((m, i) => (
          <div key={m.mes} className={`px-4 py-3.5 ${i > 0 ? "border-t border-cinza-800" : ""}`}>
            <div className="flex justify-between gap-3 text-sm font-semibold">
              <span className="text-cinza-50">{m.mes}</span>
              <span className={`tabular-nums ${m.saldo >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmt(m.saldo)}</span>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-2">
              {[["Ganhos", m.ganhos, "text-emerald-400"], ["Fixas", m.fixas, "text-orange-400"], ["Variáveis", m.variaveis, "text-violet-400"]].map(([rotulo, valor, cor]) => (
                <div key={rotulo} className="min-w-0">
                  <div className="text-[11px] text-cinza-300">{rotulo}</div>
                  <div className={`text-xs tabular-nums mt-0.5 ${cor}`}>{fmt(valor)}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="hidden sm:block bg-cinza-900 border border-cinza-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <div style={{ minWidth: "560px" }}>
            <div className="grid px-4 py-2.5 border-b border-cinza-800 text-[10px] text-cinza-350 tracking-wider"
              style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr" }}>
              <span>Mês</span><span>Ganhos</span><span>Fixas</span><span>Variáveis</span><span>Saldo geral</span>
            </div>
            {resumo.map((m, i) => {
              const temDados = m.total > 0 || m.ganhos > 0;
              return (
                <div key={m.mes}
                  className={`grid px-4 py-3 text-sm transition-colors ${temDados ? "hover:bg-cinza-850" : "opacity-30"} ${i < resumo.length - 1 ? "border-b border-cinza-850" : ""}`}
                  style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr" }}>
                  <span className={temDados ? "text-cinza-100 font-medium" : "text-cinza-350"}>{m.mes}</span>
                  <span className="font-mono text-xs text-emerald-400">{m.ganhos > 0 ? fmt(m.ganhos) : "—"}</span>
                  <span className="font-mono text-xs text-orange-400">{m.fixas > 0 ? fmt(m.fixas) : "—"}</span>
                  <span className="font-mono text-xs text-violet-400">{m.variaveis > 0 ? fmt(m.variaveis) : "—"}</span>
                  <span className={`font-mono text-xs font-semibold ${m.saldo >= 0 ? "text-emerald-400" : "text-red-400"}`}>{temDados ? fmt(m.saldo) : "—"}</span>
                </div>
              );
            })}
            <div className="grid px-4 py-3 border-t border-cinza-700 text-sm font-semibold"
              style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr 1fr" }}>
              <span className="text-cinza-350">TOTAL</span>
              <span className="font-mono text-emerald-400">{fmt(totalGanhosAnual)}</span>
              <span className="font-mono text-orange-400">{fmt(totalFixas)}</span>
              <span className="font-mono text-violet-400">{fmt(totalVariaveis)}</span>
              <span className={`font-mono ${(totalGanhosAnual - totalAnual) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{fmt(totalGanhosAnual - totalAnual)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Relatório Mensal ─────────────────────────────────────────────
function RelatorioMensal({ gastos, mes, categorizar }) {
  const [abaTabela, setAbaTabela] = useState("fixas");

  const somenteGastos = gastos.filter(g => !ehGanho(g)).sort(maisRecentePrimeiro);
  // Sem tipo preenchido conta como variável: fora dos dois grupos, sumiria do total.
  const fixas = somenteGastos.filter(ehFixa);
  const variaveis = somenteGastos.filter(g => !ehFixa(g));
  const totalFixas = somar(fixas);
  const totalVariaveis = somar(variaveis);
  const totalGeral = totalFixas + totalVariaveis;

  const porCategoria = somenteGastos.reduce((acc, g) => {
    const cat = g.categoria || "Outros";
    acc[cat] = (acc[cat] || 0) + Number(g.valor || 0);
    return acc;
  }, {});
  const catOrdenadas = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]);

  const porMeio = somenteGastos.reduce((acc, g) => {
    const meio = contaDe(g);
    acc[meio] = (acc[meio] || 0) + Number(g.valor || 0);
    return acc;
  }, {});

  const tabela = abaTabela === "fixas" ? fixas : variaveis;

  if (gastos.length === 0) {
    return <div className="text-center text-cinza-350 py-10 text-sm">Nenhum lançamento em {mes}</div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <CardsFinancas resumo={resumir(gastos)} />

      {/* Gráficos */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Por categoria */}
        <div className="bg-cinza-900 border border-cinza-800 rounded-xl p-4">
          <div className="text-xs text-cinza-350 tracking-wider mb-4">Gasto por categoria</div>
          <div className="flex flex-col gap-3">
            {catOrdenadas.map(([cat, val]) => (
              <div key={cat}>
                <div className="flex justify-between text-xs mb-0.5">
                  <span className="text-cinza-200">{cat}</span>
                  <span className="font-mono text-cinza-350">{fmt(val)}</span>
                </div>
                <MiniBar valor={val} total={totalGeral} cor={corDaCategoria(cat)} />
              </div>
            ))}
          </div>
        </div>

        {/* Por meio */}
        <div className="bg-cinza-900 border border-cinza-800 rounded-xl p-4">
          <div className="text-xs text-cinza-350 tracking-wider mb-4">Por conta</div>
          <div className="flex flex-col gap-4">
            {Object.entries(porMeio).map(([meio, val]) => {
              const pct = totalGeral > 0 ? ((val / totalGeral) * 100).toFixed(1) : 0;
              const cor = meio === "Nubank" ? "#a78bfa" : meio === "Mercado Pago" ? "#fbbf24" : "#94a3b8";
              return (
                <div key={meio}>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm">{iconeConta(meio)} {meio}</span>
                    <div className="text-right">
                      <div className="font-mono text-sm" style={{ color: cor }}>{fmt(val)}</div>
                      <div className="text-xs text-cinza-350">{pct}%</div>
                    </div>
                  </div>
                  <MiniBar valor={val} total={totalGeral} cor={cor} />
                </div>
              );
            })}
          </div>
          <div className="mt-6 pt-4 border-t border-cinza-800 grid grid-cols-2 gap-3">
            <div className="text-center">
              <div className="text-xs text-cinza-350 mb-1">Fixas</div>
              <div className="font-mono text-sm text-orange-400">{fmt(totalFixas)}</div>
              <div className="text-xs text-cinza-350">{totalGeral > 0 ? ((totalFixas/totalGeral)*100).toFixed(1) : 0}%</div>
            </div>
            <div className="text-center">
              <div className="text-xs text-cinza-350 mb-1">Variáveis</div>
              <div className="font-mono text-sm text-violet-400">{fmt(totalVariaveis)}</div>
              <div className="text-xs text-cinza-350">{totalGeral > 0 ? ((totalVariaveis/totalGeral)*100).toFixed(1) : 0}%</div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabela */}
      <div className="bg-cinza-900 border border-cinza-800 rounded-xl overflow-hidden">
        <div className="flex border-b border-cinza-800">
          {[
            { id: "fixas", label: `Fixas (${fixas.length})` },
            { id: "variaveis", label: `Variáveis (${variaveis.length})` },
          ].map(a => (
            <button key={a.id} onClick={() => setAbaTabela(a.id)}
              className={`px-5 py-3 text-xs font-medium border-b-2 transition-all
                ${abaTabela === a.id ? "border-roxo-700 text-roxo-400" : "border-transparent text-cinza-200 hover:text-cinza-300"}`}>
              {a.label}
            </button>
          ))}
          <div className="ml-auto px-4 flex items-center">
            <span className="font-mono text-sm text-cinza-350">
              {fmt(abaTabela === "fixas" ? totalFixas : totalVariaveis)}
            </span>
          </div>
        </div>
        {tabela.length === 0 && <div className="text-center text-cinza-300 py-8 text-sm">Nada aqui neste mês</div>}
        {tabela.map((g, i) => (
          <div key={g.id} className={`flex items-center gap-3 px-4 py-3 ${i < tabela.length - 1 ? "border-b border-cinza-850" : ""}`}>
            <span className="w-12 shrink-0 text-xs text-cinza-200">{g.data}</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-cinza-100 truncate">{g.descricao}</div>
              <div className="text-xs text-cinza-300 mt-0.5">
                <EtiquetaCategoria categoria={g.categoria} nome={g.descricao} onAbrir={() => categorizar.abrirGasto(g)} /> · {contaDe(g)}
              </div>
            </div>
            <span className="shrink-0 text-sm font-semibold text-red-400 tabular-nums">{fmt(g.valor)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Página principal ─────────────────────────────────────────────
export default function Financeiro() {
  const { setCfg } = useHeader();
  const [visao, setVisao] = useState("mes"); // "mes" | "ano"
  const [atual, setAtual] = useState(periodoAtual);
  const [periodo, setPeriodo] = useState(atual);
  const [ano, setAno] = useState(() => periodoAtual().slice(0, 4));
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [aviso, setAviso] = useState(null);
  const previsoes = usePrevisoes(setAviso);
  const { planejadas } = previsoes;
  const categorizar = useCategoria({ todos, setTodos, salvarPlanejada: previsoes.salvar });

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  const periodos = useMemo(() => listarPeriodos(todos), [todos]);
  const anos = useMemo(() => [...new Set(periodos.map(p => p.slice(0, 4)))], [periodos]);
  const gastosMes = useMemo(() => todos.filter(g => periodoDe(g) === periodo), [todos, periodo]);
  // Relatório de cada mês da linha do tempo: o que passou é real, o que vem é previsão.
  const meses = useMemo(() => {
    const lista = [...periodos];
    for (let i = 1; i <= MESES_A_FRENTE; i++) {
      const p = moverPeriodo(atual, i);
      if (!lista.includes(p)) lista.push(p);
    }
    return lista.map(p => {
      if (statusDoPeriodo(p, atual) !== "previsao") {
        return { periodo: p, valor: fmt(somar(todos.filter(g => periodoDe(g) === p && !ehGanho(g)))) };
      }
      const { certo, diaADia } = preverMes(todos, p, atual, planejadas);
      return { periodo: p, valor: `~ ${fmt(certo + diaADia)}` };
    });
  }, [periodos, todos, atual, planejadas]);
  const status = statusDoPeriodo(periodo, atual);
  const previsao = useMemo(() => (status === "concluido" ? null : preverMes(todos, periodo, atual, planejadas)), [todos, periodo, atual, status, planejadas]);
  const gastosAno = useMemo(() => todos.filter(g => periodoDe(g)?.startsWith(ano)), [todos, ano]);

  async function carregar() {
    try {
      const lista = await buscarGastos();
      setTodos(lista);
      setErro(false);
    } catch {
      setErro(true);
    } finally {
      setLoading(false);
    }
  }

  // Busca inicial ao montar — carregar só seta estado depois do await,
  // mas a regra não distingue isso do caso síncrono.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { carregar(); }, []);

  // App aberto na virada do mês: a previsão vira atual sem precisar recarregar.
  useEffect(() => {
    const conferir = () => {
      const agora = periodoAtual();
      if (document.hidden || agora === atual) return;
      setAtual(agora);
      setPeriodo(p => (p === atual ? agora : p));
    };
    document.addEventListener("visibilitychange", conferir);
    return () => document.removeEventListener("visibilitychange", conferir);
  }, [atual]);

  useEffect(() => {
    const quantos = (visao === "ano" ? gastosAno : gastosMes).length;
    setCfg({
      title: "Financeiro",
      subtitle: `${quantos} ${quantos === 1 ? "lançamento" : "lançamentos"}`,
      right: (
        <div className="flex rounded-xl border border-cinza-700 overflow-hidden shrink-0">
          {[{ id: "mes", label: "Mensal" }, { id: "ano", label: "Anual" }].map(v => (
            <button key={v.id} onClick={() => setVisao(v.id)}
              className={`px-4 py-2.5 sm:py-2 text-xs font-medium transition-all
                ${visao === v.id ? "bg-roxo-700 text-white" : "text-cinza-200 hover:text-cinza-50"}`}>
              {v.label}
            </button>
          ))}
        </div>
      ),
      secondRow: visao === "mes"
        ? null
        : <SeletorPeriodo opcoes={anos} valor={ano} onChange={setAno} rotulo={a => a} />,
    });
  }, [visao, ano, anos, gastosMes, gastosAno]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-4 md:px-6 py-5">
        {loading ? (
          <div className="text-center text-cinza-350 py-10 text-sm">Carregando...</div>
        ) : erro ? (
          <div className="text-center py-10 text-sm text-cinza-200">
            Não consegui carregar seus lançamentos.
            <button onClick={carregar} className="block mx-auto mt-3 px-4 py-2 rounded-xl border border-cinza-700 text-roxo-400">Tentar de novo</button>
          </div>
        ) : visao === "ano" ? (
          <RelatorioAnual gastos={gastosAno} />
        ) : (
          <div className="flex flex-col gap-5">
            <LinhaDoTempo meses={meses} atual={atual} selecionado={periodo} onChange={setPeriodo} />
            {status !== "concluido" && (
              <PrevisaoEditavel previsoes={previsoes} periodo={periodo} atual={atual}>
                {edicao => status === "previsao" ? <RelatorioPrevisao periodo={periodo} previsao={previsao} edicao={edicao} categorizar={categorizar} /> : (
                  <FaltaCair previsao={previsao} edicao={edicao} categorizar={categorizar} gasto={somar(gastosMes.filter(g => !ehGanho(g)))}
                    dadosAte={gastosMes.filter(g => !lerParcela(g)).sort(maisRecentePrimeiro)[0]?.data} />
                )}
              </PrevisaoEditavel>
            )}
            {status !== "previsao" && <RelatorioMensal categorizar={categorizar} gastos={gastosMes} mes={nomePeriodo(periodo)} />}
          </div>
        )}
      </div>
      <JanelaCategoria {...categorizar} />
      {aviso && (
        <div role="alert" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-max max-w-[90vw] px-4 py-3 rounded-xl text-sm text-white bg-red-500 animate-fade-in">{aviso}</div>
      )}
    </div>
  );
}
