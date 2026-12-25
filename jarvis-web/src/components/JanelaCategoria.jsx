import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { api } from "../lib/api";
import { corDaCategoria, fmt } from "../lib/financas";
import { useFala } from "../lib/useFala";
import BotaoFala from "./BotaoFala";
import Modal from "./Modal";
import PainelFala from "./PainelFala";

function Conteudo({ alvo, categorias, onTrocar, onFechar }) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState(null);
  const [opcoes, setOpcoes] = useState([]);
  const aberta = useRef(true);
  useEffect(() => { aberta.current = true; return () => { aberta.current = false; }; }, []);

  async function escolher(categoria) {
    setOcupado(true);
    const ok = await onTrocar(alvo, categoria);
    if (!aberta.current) return;
    setOcupado(false);
    if (!ok) setRecado("Não consegui salvar. Tente de novo.");
  }

  async function entender(dito) {
    const t = dito.trim();
    if (!t || ocupado) return;
    setTexto(t);
    setRecado(null);
    setOpcoes([]);
    setOcupado(true);
    let r = null, motivo = "Sem resposta do servidor.";
    try {
      const res = await api("/api/gastos/categoria", {
        method: "POST", signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ texto: t, descricao: alvo.nome, valor: alvo.valor, natureza: alvo.ganho ? "ganho" : "gasto" }),
      });
      const data = await res.json();
      if (res.ok) r = data;
      else if (data.erro) motivo = data.erro;
    } catch { /* avisa abaixo */ }
    if (!aberta.current) return;
    if (r?.categoria) { await escolher(r.categoria); return; }
    setOcupado(false);
    setOpcoes(r?.opcoes || []);
    setRecado(!r ? `${motivo} Escolha na lista.` : r.opcoes.length ? "Fiquei em dúvida. É uma destas?" : "Não achei uma categoria para isso. Escolha na lista.");
  }

  const fala = useFala({
    arrumarTexto: false,
    onEnviar: f => entender(f.texto),
    onRevisar: f => setTexto(f.texto),
    onAviso: (titulo, corpo) => setRecado(`${titulo}. ${corpo}`),
  });
  const gravando = fala.fase !== "parado";
  const Opcao = ({ nome, destaque }) => (
    <button type="button" onClick={() => escolher(nome)} disabled={ocupado} aria-pressed={nome === alvo.categoria}
      className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm border transition-colors disabled:opacity-50
        ${destaque ? "border-amber-500/60 text-amber-400" : nome === alvo.categoria ? "border-roxo-700 bg-roxo-700/13 text-roxo-400" : "border-cinza-700 text-cinza-100 hover:border-cinza-600"}`}>
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: corDaCategoria(nome) }} />{nome}
    </button>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Mudar categoria"
      className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-md mx-auto flex flex-col max-h-[85dvh]">
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-cinza-800 shrink-0">
        <div className="min-w-0">
          <div className="text-base font-semibold text-cinza-50 break-words">{alvo.nome}</div>
          <div className="text-xs text-cinza-300 mt-0.5">{fmt(alvo.valor)} · {alvo.detalhe}</div>
        </div>
        <button onClick={onFechar} aria-label="Fechar" className="p-3 -m-3 text-cinza-200 hover:text-cinza-50 text-lg leading-none">✕</button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-5 pb-3 flex flex-col gap-4">
        {(recado || opcoes.length > 0) && (
          <div role="alert">
            <div className="text-sm text-amber-400">{recado}</div>
            {opcoes.length > 0 && <div className="flex flex-wrap gap-2 mt-2.5">{opcoes.map(o => <Opcao key={o} nome={o} destaque />)}</div>}
          </div>
        )}
        <div>
          <div className="text-xs text-cinza-200 mb-2.5">Toque na categoria, ou conte embaixo o que foi</div>
          <div className="flex flex-wrap gap-2">{categorias.map(c => <Opcao key={c} nome={c} />)}</div>
        </div>
        {alvo.ids?.length > 1 && <div className="text-xs text-cinza-300">Muda os {alvo.ids.length} lançamentos desta mesma compra.</div>}
      </div>

      <div data-barra-fala className="shrink-0 flex items-end gap-2 px-4 py-3 border-t border-cinza-800">
        <div className="flex-1 min-w-0 grid bg-cinza-850 border border-cinza-700 rounded-3xl">
          <input value={ocupado ? "Vendo a categoria..." : texto} onChange={e => setTexto(e.target.value)} readOnly={ocupado} inert={gravando}
            onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); entender(texto); } }}
            placeholder="Ex: troquei o óleo da moto" aria-label="O que foi este lançamento" enterKeyHint="send" maxLength={300}
            className={`col-start-1 row-start-1 self-end min-w-0 h-12 px-4 bg-transparent text-cinza-50 placeholder-cinza-350 outline-none transition-opacity duration-200 ${gravando ? "opacity-0" : ocupado ? "opacity-60" : ""}`} />
          {gravando && <div className="col-start-1 row-start-1 min-w-0"><PainelFala fala={fala} /></div>}
        </div>
        <BotaoFala fala={fala} temTexto={!!texto.trim()} onEnviar={() => entender(texto)} ocupado={ocupado} />
      </div>
    </div>
  );
}

/**
 * Janela para corrigir a categoria: tocando nela, digitando ou falando o que
 * foi. Junto vem o aviso com "Desfazer". Recebe o que devolve `useCategoria`.
 */
export default function JanelaCategoria({ alvo, feito, trocar, fechar }) {
  const [conteudo, setConteudo] = useState(null);
  const [categorias, setCategorias] = useState([]);
  if (alvo && alvo !== conteudo) setConteudo(alvo);

  useEffect(() => {
    supabase.from("categorias").select("nome, tipo").in("tipo", ["gasto", "ganho"]).order("nome").then(({ data }) => setCategorias(data || []));
  }, []);

  useEffect(() => {
    if (!alvo) return;
    const esc = e => { if (e.key === "Escape") fechar(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [alvo, fechar]);

  return (
    <>
      <Modal open={!!alvo} onClose={fechar} align="bottom">
        {conteudo && <Conteudo key={conteudo.nome + (conteudo.planejada?.id || conteudo.ids.join())} alvo={conteudo} onTrocar={trocar} onFechar={fechar}
          categorias={categorias.filter(c => c.tipo === (conteudo.ganho ? "ganho" : "gasto")).map(c => c.nome)} />}
      </Modal>
      {feito && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-max max-w-[calc(100vw-2rem)] flex items-center gap-1 pl-4 pr-2 py-1 rounded-xl text-sm text-cinza-50 bg-cinza-800 border border-cinza-700 shadow-lg animate-fade-in">
          <span className="min-w-0 py-2 pr-2 break-words">{feito.texto}</span>
          {feito.desfazer && <button onClick={feito.desfazer} className="shrink-0 px-3 py-2 font-semibold text-roxo-400">Desfazer</button>}
        </div>
      )}
    </>
  );
}
