import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../lib/supabase";
import { useHeader } from "../contexts/useHeader";
import Modal from "../components/Modal";
import SeletorPeriodo from "../components/SeletorPeriodo";
import CardsFinancas from "../components/CardsFinancas";
import FiltroLancamentos from "../components/FiltroLancamentos";
import { api } from "../lib/api";
import {
  buscarGastos, contaDe, corDaCategoria, ehFixa, ehGanho, fmt, iconeConta, listarPeriodos,
  maisRecentePrimeiro, MESES, nomePeriodo, periodoAtual, periodoDe, resumir, somar,
} from "../lib/financas";

const CAT_ABREV = {
  "Dívidas/Empréstimo": "Dívidas",
  "Cuidados Pessoais": "Cuidados",
  "Cartão/Fatura": "Cartão",
  "Transferência recebida": "Transferência",
  "iFood (Entrega)": "iFood Ent.",
  "Outros ganhos": "Outros G.",
};

const FILTRO_VAZIO = { natureza: "Tudo", busca: "", tipos: [], contas: [], categorias: [] };
const semAcento = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// ── Célula de categoria editável ──────────────────────────────────
function CatCell({ gasto, categorias, onSalvar }) {
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const selectRef = useRef();

  useEffect(() => { if (editando && selectRef.current) selectRef.current.focus(); }, [editando]);

  async function salvar(novacat) {
    if (novacat === gasto.categoria) { setEditando(false); return; }
    setSalvando(true);
    await onSalvar(gasto.id, "categoria", novacat);
    setSalvando(false);
    setEditando(false);
  }

  if (editando) {
    const doTipo = categorias.filter(c => c.tipo === (ehGanho(gasto) ? "ganho" : "gasto")).map(c => c.nome);
    const opcoes = [...new Set([...doTipo, gasto.categoria].filter(Boolean))];
    return (
      <select ref={selectRef} defaultValue={gasto.categoria}
        onChange={e => salvar(e.target.value)}
        onBlur={() => setEditando(false)}
        className="text-[10px] px-1.5 py-0.5 rounded border border-roxo-700 bg-cinza-850 text-cinza-50 outline-none w-full cursor-pointer"
        style={{ maxWidth: 140 }}>
        {opcoes.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
    );
  }

  return (
    <span onClick={() => setEditando(true)} title={`${gasto.categoria} — clique para editar`}
      className="text-[11px] px-2 py-1 rounded-md w-fit max-w-full truncate cursor-pointer hover:opacity-70 transition-opacity"
      style={{ background: `${corDaCategoria(gasto.categoria)}20`, color: corDaCategoria(gasto.categoria) }}>
      {salvando ? "..." : (CAT_ABREV[gasto.categoria] || gasto.categoria || "Sem categoria")}
    </span>
  );
}

// ── Célula de tipo editável ───────────────────────────────────────
function TipoCell({ gasto, onSalvar }) {
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const selectRef = useRef();

  useEffect(() => { if (editando && selectRef.current) selectRef.current.focus(); }, [editando]);

  async function salvar(novo) {
    if (novo === gasto.tipo) { setEditando(false); return; }
    setSalvando(true);
    await onSalvar(gasto.id, "tipo", novo);
    setSalvando(false);
    setEditando(false);
  }

  if (editando) {
    return (
      <select ref={selectRef} defaultValue={gasto.tipo || "variavel"}
        onChange={e => salvar(e.target.value)}
        onBlur={() => setEditando(false)}
        className="text-[10px] px-1.5 py-0.5 rounded border border-roxo-700 bg-cinza-850 text-cinza-50 outline-none cursor-pointer">
        <option value="fixa">Fixa</option>
        <option value="variavel">Variável</option>
      </select>
    );
  }

  return (
    <span onClick={() => setEditando(true)} title="Clique para editar"
      className={`text-[11px] px-2 py-1 rounded-md w-fit cursor-pointer hover:opacity-70 transition-opacity
        ${gasto.tipo === "fixa" ? "bg-orange-400/10 text-orange-400" : "bg-violet-400/10 text-violet-400"}`}>
      {salvando ? "..." : gasto.tipo === "fixa" ? "Fixa" : "Var."}
    </span>
  );
}

export default function Gastos() {
  const { setCfg } = useHeader();
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [filtro, setFiltro] = useState(FILTRO_VAZIO);
  const [periodo, setPeriodo] = useState(periodoAtual);
  const [categorias, setCategorias] = useState([]);
  const [excluindo, setExcluindo] = useState(null);
  const [excluindoConteudo, setExcluindoConteudo] = useState(null);
  if (excluindo && excluindo !== excluindoConteudo) setExcluindoConteudo(excluindo);
  const [toast, setToast] = useState(null);

  function showToast(message, type = "success") {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }

  const [modalExtrato, setModalExtrato] = useState(false);
  const [extratoLoading, setExtratoLoading] = useState(false);
  const [extratoResultado, setExtratoResultado] = useState(null);
  const [selecionadas, setSelecionadas] = useState({});
  const [selecionadasDup, setSelecionadasDup] = useState({});
  const [confirmando, setConfirmando] = useState(false);
  const [extratoTexto, setExtratoTexto] = useState("");
  const [extratoArquivo, setExtratoArquivo] = useState(null);
  const fileRef = useRef();

  async function carregar() {
    try {
      const lista = await buscarGastos();
      setTodos(lista);
      setErro(false);
      return lista;
    } catch {
      setErro(true);
      return [];
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    (async () => {
      const lista = await carregar();
      // Mês atual ainda vazio (dia 1º): abre no último que tem lançamento.
      const comDados = lista.map(periodoDe).filter(p => p && p <= periodoAtual()).sort();
      if (comDados.length) setPeriodo(comDados[comDados.length - 1]);
    })();
    supabase.from("categorias").select("nome, tipo").in("tipo", ["gasto", "ganho"]).order("nome")
      .then(({ data }) => setCategorias(data || []));
  }, []);

  async function excluir(g) {
    setExcluindo(null);
    const { error } = await supabase.from("gastos").delete().eq("id", g.id);
    if (error) { showToast("Não consegui excluir. Tente de novo.", "error"); return; }
    setTodos(l => l.filter(x => x.id !== g.id));
    showToast("Lançamento excluído");
  }

  async function salvarCampo(id, campo, valor) {
    const { error } = await supabase.from("gastos").update({ [campo]: valor }).eq("id", id);
    if (error) { showToast("Não consegui salvar. Tente de novo.", "error"); return; }
    setTodos(l => l.map(x => x.id === id ? { ...x, [campo]: valor } : x));
  }

  async function analisarExtrato() {
    if (!extratoArquivo) return;
    setExtratoLoading(true);
    setExtratoResultado(null);
    try {
      const base64 = await new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result.split(",")[1]);
        reader.onerror = rej;
        reader.readAsDataURL(extratoArquivo);
      });
      const response = await api("/api/extrato/analisar", {
        method: "POST",
        body: JSON.stringify({ base64, mimetype: extratoArquivo.type, contexto: extratoTexto }),
      });
      const data = await response.json();
      if (data.erro) throw new Error(data.erro);
      setExtratoResultado(data);
      const sel = {};
      data.novas.forEach((_, i) => { sel[i] = true; });
      setSelecionadas(sel);
    } catch (err) {
      showToast("Erro ao analisar extrato: " + err.message, "error");
    }
    setExtratoLoading(false);
  }

  function fecharModalExtrato() {
    setModalExtrato(false);
    // Atraso pra não limpar o conteúdo antes da animação de saída do Modal terminar (200ms, ver components/Modal.jsx)
    setTimeout(() => {
      setExtratoResultado(null);
      setExtratoTexto("");
      setExtratoArquivo(null);
      setSelecionadasDup({});
      if (fileRef.current) fileRef.current.value = "";
    }, 200);
  }

  async function confirmarExtrato() {
    if (!extratoResultado) return;
    setConfirmando(true);
    const dupsSelecionadas = extratoResultado.duplicatas.filter((_, i) => selecionadasDup[i]);
    const paraAdicionar = [
      ...extratoResultado.novas.filter((_, i) => selecionadas[i]),
      ...dupsSelecionadas,
    ];
    if (paraAdicionar.length === 0) { showToast("Selecione pelo menos uma transação.", "error"); setConfirmando(false); return; }
    try {
      const response = await api("/api/extrato/confirmar", {
        method: "POST",
        body: JSON.stringify({ transacoes: paraAdicionar }),
      });
      const data = await response.json();
      if (data.erro) throw new Error(data.erro);

      const mesImportado = paraAdicionar[0]?.mes;
      fecharModalExtrato();

      // Abre no mês importado: o mais recente com aquele nome.
      const alvo = listarPeriodos(await carregar()).filter(p => MESES[Number(p.slice(5)) - 1] === mesImportado).pop();
      if (alvo) setPeriodo(alvo);

      showToast(`${data.adicionados} lançamentos adicionados com sucesso!`);
    } catch (err) {
      showToast("Erro ao confirmar: " + err.message, "error");
    }
    setConfirmando(false);
  }

  const periodos = useMemo(() => listarPeriodos(todos), [todos]);
  const gastos = useMemo(
    () => todos.filter(g => periodoDe(g) === periodo).sort(maisRecentePrimeiro),
    [todos, periodo]
  );
  const unicos = campo => [...new Set(gastos.map(campo).filter(Boolean))];

  const busca = semAcento(filtro.busca.trim());
  const filtrados = gastos.filter(g =>
    (filtro.natureza === "Tudo" || (filtro.natureza === "Ganhos") === ehGanho(g))
    && (!filtro.tipos.length || filtro.tipos.includes(ehFixa(g) ? "Fixa" : "Variável"))
    && (!filtro.contas.length || filtro.contas.includes(contaDe(g)))
    && (!filtro.categorias.length || filtro.categorias.includes(g.categoria))
    && (!busca || semAcento(g.descricao).includes(busca)));

  const saidas = somar(filtrados.filter(g => !ehGanho(g)));
  const entradas = somar(filtrados.filter(ehGanho));

  useEffect(() => {
    setCfg({
      title: "Lançamentos",
      subtitle: `${filtrados.length} ${filtrados.length === 1 ? "lançamento" : "lançamentos"}`,
      right: (
        <button onClick={() => setModalExtrato(true)}
          className="flex items-center gap-2 px-4 py-1.5 bg-roxo-700 hover:bg-roxo-600 rounded-lg text-xs font-semibold text-white transition-colors shrink-0">
          Importar extrato
        </button>
      ),
      secondRow: <SeletorPeriodo opcoes={periodos} valor={periodo} onChange={setPeriodo} rotulo={nomePeriodo} />,
    });
  }, [filtrados.length, periodo, periodos]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-4 md:px-6 py-5">
        <CardsFinancas resumo={resumir(gastos)} />

        <div className="my-5">
          <FiltroLancamentos filtro={filtro} onChange={setFiltro} total={filtrados.length}
            contas={unicos(contaDe)} categorias={unicos(g => g.categoria)} />
        </div>

        {loading ? (
          <div className="text-center text-cinza-350 py-10 text-sm">Carregando...</div>
        ) : erro ? (
          <div className="text-center py-10 text-sm text-cinza-200">
            Não consegui carregar seus lançamentos.
            <button onClick={carregar} className="block mx-auto mt-3 px-4 py-2 rounded-xl border border-cinza-700 text-roxo-400">Tentar de novo</button>
          </div>
        ) : (
          <div className="bg-cinza-900 border border-cinza-800 rounded-xl overflow-hidden">
            <div className="hidden lg:grid gap-2 px-4 py-2.5 border-b border-cinza-800 text-xs text-cinza-300"
              style={{ gridTemplateColumns: "56px minmax(0,1fr) 110px 125px 105px 52px 24px" }}>
              <span>Data</span><span>Descrição</span><span>Valor</span><span>Conta</span><span>Categoria</span><span>Tipo</span><span />
            </div>

            {filtrados.length === 0 ? (
              <div className="text-center text-cinza-350 py-10 text-sm">{gastos.length ? "Nenhum lançamento com esse filtro" : `Nenhum lançamento em ${nomePeriodo(periodo)}`}</div>
            ) : filtrados.map((g, i) => (
              <div key={g.id}>
                {/* Desktop */}
                <div className={`hidden lg:grid items-center px-4 py-3 hover:bg-cinza-850 transition-colors gap-2 ${i < filtrados.length - 1 ? "border-b border-cinza-850" : ""}`}
                  style={{ gridTemplateColumns: "56px minmax(0,1fr) 110px 125px 105px 52px 24px" }}>
                  <span className="font-mono text-xs text-cinza-200">{g.data}</span>
                  <span className="text-cinza-100 font-medium truncate pr-1 text-sm">{g.descricao}</span>
                  <span className={`font-mono text-xs font-semibold ${g.natureza === "ganho" ? "text-emerald-400" : "text-red-400"}`}>{g.natureza === "ganho" ? "+" : ""}{fmt(g.valor)}</span>
                  <span className="text-xs text-cinza-350 truncate">
                    {iconeConta(contaDe(g))} {contaDe(g)}
                  </span>
                  <CatCell gasto={g} categorias={categorias} onSalvar={salvarCampo} />
                  <TipoCell gasto={g} onSalvar={salvarCampo} />
                  <button onClick={() => setExcluindo(g)} aria-label={`Excluir ${g.descricao}`} className="p-2 -m-2 text-cinza-300 hover:text-red-400 transition-colors text-xs">✕</button>
                </div>

                {/* Mobile */}
                <div className={`lg:hidden px-4 py-3 flex gap-3 items-start hover:bg-cinza-850 transition-colors ${i < filtrados.length - 1 ? "border-b border-cinza-850" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-cinza-100 truncate">{g.descricao}</span>
                      <span className={`font-mono text-sm font-semibold shrink-0 ${g.natureza === "ganho" ? "text-emerald-400" : "text-red-400"}`}>{g.natureza === "ganho" ? "+" : ""}{fmt(g.valor)}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className="text-xs text-cinza-200">{g.data}</span>
                      <span className="text-xs text-cinza-300">{iconeConta(contaDe(g))} {contaDe(g)}</span>
                      <CatCell gasto={g} categorias={categorias} onSalvar={salvarCampo} />
                      <TipoCell gasto={g} onSalvar={salvarCampo} />
                    </div>
                  </div>
                  <button onClick={() => setExcluindo(g)} aria-label={`Excluir ${g.descricao}`} className="p-3 -m-3 text-cinza-300 hover:text-red-400 transition-colors text-xs">✕</button>
                </div>
              </div>
            ))}

            {filtrados.length > 0 && (
              <div className="px-4 py-3.5 border-t border-cinza-700 flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-sm">
                <span className="text-xs text-cinza-300">Total da lista</span>
                <span className="flex flex-wrap gap-x-4 tabular-nums font-semibold">
                  {entradas > 0 && <span className="text-emerald-400">+{fmt(entradas)}</span>}
                  {(saidas > 0 || !entradas) && <span className="text-red-400">{fmt(saidas)}</span>}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 px-5 py-3 rounded-xl shadow-lg text-sm font-medium text-white transition-all animate-fade-in
          ${toast.type === "error" ? "bg-red-500" : "bg-emerald-500"}`}>
          <span>{toast.type === "error" ? "✕" : "✓"}</span>
          {toast.message}
        </div>
      )}

      <Modal open={!!excluindo} onClose={() => setExcluindo(null)}>
        {excluindoConteudo && (
          <div className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-sm mx-auto p-5">
            <div className="text-sm font-semibold text-cinza-50">Excluir este lançamento?</div>
            <div className="text-sm text-cinza-200 mt-2 break-words">{excluindoConteudo.descricao} · {fmt(excluindoConteudo.valor)} · {excluindoConteudo.data}</div>
            <div className="text-xs text-cinza-300 mt-2">Não dá para desfazer.</div>
            <div className="flex gap-2.5 mt-5">
              <button onClick={() => setExcluindo(null)} className="flex-1 py-2.5 rounded-xl text-sm border border-cinza-700 text-cinza-200">Cancelar</button>
              <button onClick={() => excluir(excluindoConteudo)} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-red-500 hover:bg-red-600 text-white">Excluir</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal extrato */}
      <Modal open={modalExtrato} onClose={fecharModalExtrato}>
        <div className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-2xl mx-auto max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-cinza-800">
              <div>
                <div className="font-semibold">Importar Extrato</div>
                <div className="text-xs text-cinza-350 mt-0.5">Anexe o PDF ou foto e descreva o contexto</div>
              </div>
              <button onClick={fecharModalExtrato}
                className="text-cinza-200 hover:text-cinza-50 transition-colors text-lg">✕</button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              {!extratoResultado ? (
                <div className="flex flex-col gap-4">
                  {/* Chip do arquivo selecionado */}
                  {extratoArquivo && (
                    <div className="flex items-center gap-2 px-3 py-2 bg-roxo-700/8 border border-roxo-700/25 rounded-xl w-fit max-w-full">
                      <span className="text-sm">{extratoArquivo.type.includes("pdf") ? "📄" : "🖼️"}</span>
                      <span className="text-xs text-roxo-400 truncate max-w-[260px]">{extratoArquivo.name}</span>
                      <button onClick={() => { setExtratoArquivo(null); fileRef.current.value = ""; }}
                        className="text-cinza-200 hover:text-red-400 transition-colors text-xs ml-1">✕</button>
                    </div>
                  )}

                  {/* Input de texto + botão de anexo */}
                  <div className="flex items-end gap-2 bg-cinza-950 border border-cinza-700 rounded-xl px-4 py-3 focus-within:border-roxo-700 transition-colors">
                    <input ref={fileRef} type="file" accept=".pdf,image/*" className="hidden"
                      onChange={e => e.target.files[0] && setExtratoArquivo(e.target.files[0])} />
                    <textarea
                      value={extratoTexto}
                      onChange={e => setExtratoTexto(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && extratoArquivo) { e.preventDefault(); analisarExtrato(); } }}
                      placeholder="Ex: fatura de junho, Nubank..."
                      rows={2}
                      className="flex-1 bg-transparent text-sm text-cinza-50 placeholder-cinza-350 outline-none resize-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => fileRef.current?.click()}
                        title="Anexar arquivo"
                        className="text-cinza-350 hover:text-roxo-400 transition-colors text-lg">
                        📎
                      </button>
                      <button
                        onClick={analisarExtrato}
                        disabled={!extratoArquivo || extratoLoading}
                        className="px-4 py-1.5 bg-roxo-700 hover:bg-roxo-600 disabled:opacity-30 disabled:cursor-not-allowed rounded-lg text-xs font-semibold text-white transition-colors">
                        {extratoLoading ? (
                          <span className="flex items-center gap-1.5">
                            <span className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin inline-block" />
                            Analisando...
                          </span>
                        ) : "Analisar →"}
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] text-cinza-300">PDF ou imagem · Nubank ou Mercado Pago · Enter para analisar</div>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {extratoResultado.novas.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="text-xs text-cinza-350 tracking-wider">✅ {extratoResultado.novas.length} NOVAS TRANSAÇÕES</div>
                        <button onClick={() => {
                          const allSel = Object.values(selecionadas).every(v => v);
                          const novo = {};
                          extratoResultado.novas.forEach((_, i) => { novo[i] = !allSel; });
                          setSelecionadas(novo);
                        }} className="text-xs text-roxo-700 hover:text-roxo-400">
                          {Object.values(selecionadas).every(v => v) ? "Desmarcar todas" : "Selecionar todas"}
                        </button>
                      </div>
                      <div className="flex flex-col gap-2">
                        {extratoResultado.novas.map((t, i) => {
                          const isGanho = t.natureza === "ganho";
                          return (
                            <div key={i} onClick={() => setSelecionadas(s => ({ ...s, [i]: !s[i] }))}
                              className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all
                                ${selecionadas[i]
                                  ? isGanho ? "border-emerald-500 bg-emerald-500/10" : "border-roxo-700 bg-roxo-700/6"
                                  : "border-cinza-800 hover:border-cinza-600"}`}>
                              <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0
                                ${selecionadas[i]
                                  ? isGanho ? "border-emerald-500 bg-emerald-500" : "border-roxo-700 bg-roxo-700"
                                  : "border-cinza-600"}`}>
                                {selecionadas[i] && <span className="text-[10px] text-white font-bold">✓</span>}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {isGanho && <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-medium">GANHO</span>}
                                  <span className="text-sm font-medium text-cinza-100 truncate">{t.descricao}</span>
                                </div>
                                <div className="text-xs text-cinza-200 mt-0.5">{t.data} · {iconeConta(contaDe(t))} {contaDe(t)}</div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className={`font-mono text-sm font-semibold ${isGanho ? "text-emerald-400" : "text-red-400"}`}>{isGanho ? "+" : ""}{fmt(t.valor)}</div>
                                <div className="text-[10px] px-1.5 py-0.5 rounded mt-1"
                                  style={{ background: `${corDaCategoria(t.categoria)}20`, color: corDaCategoria(t.categoria) }}>
                                  {t.categoria}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {extratoResultado.duplicatas.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="text-xs text-cinza-350 tracking-wider">⚠️ {extratoResultado.duplicatas.length} POSSÍVEIS DUPLICATAS</div>
                        <span className="text-[10px] text-cinza-350">clique para incluir mesmo assim</span>
                      </div>
                      <div className="flex flex-col gap-2">
                        {extratoResultado.duplicatas.map((t, i) => (
                          <div key={i} onClick={() => setSelecionadasDup(s => ({ ...s, [i]: !s[i] }))}
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all
                              ${selecionadasDup[i] ? "border-amber-500 bg-amber-500/10 opacity-100" : "border-cinza-800 opacity-50 hover:opacity-75"}`}>
                            <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0
                              ${selecionadasDup[i] ? "border-amber-500 bg-amber-500" : "border-red-400"}`}>
                              {selecionadasDup[i] && <span className="text-[10px] text-white font-bold">✓</span>}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm text-cinza-100 truncate">{t.descricao}</div>
                              <div className="text-xs text-cinza-200 mt-0.5">{t.data} · {iconeConta(contaDe(t))} {contaDe(t)}</div>
                            </div>
                            <span className="font-mono text-sm text-red-400">{fmt(t.valor)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {extratoResultado && (
              <div className="px-6 py-4 border-t border-cinza-800 flex items-center justify-between">
                <div className="text-xs text-cinza-200">
                  {Object.values(selecionadas).filter(v => v).length + Object.values(selecionadasDup).filter(v => v).length} selecionadas ·{" "}
                  {fmt(somar([
                    ...extratoResultado.novas.filter((_, i) => selecionadas[i]),
                    ...extratoResultado.duplicatas.filter((_, i) => selecionadasDup[i]),
                  ].filter(t => !ehGanho(t))))} em gastos
                </div>
                <div className="flex gap-3">
                  <button onClick={() => { setExtratoResultado(null); setSelecionadas({}); setSelecionadasDup({}); setExtratoArquivo(null); setExtratoTexto(""); if (fileRef.current) fileRef.current.value = ""; }}
                    className="px-4 py-2 text-xs text-cinza-200 hover:text-cinza-50 transition-colors">Voltar</button>
                  <button onClick={confirmarExtrato} disabled={confirmando}
                    className="px-5 py-2 bg-roxo-700 hover:bg-roxo-600 disabled:opacity-50 rounded-lg text-xs font-semibold text-white transition-colors">
                    {confirmando ? "Adicionando..." : `Adicionar ${[...Object.values(selecionadas), ...Object.values(selecionadasDup)].filter(Boolean).length}`}
                  </button>
                </div>
              </div>
            )}
          </div>
      </Modal>
    </div>
  );
}
