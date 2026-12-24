import { useState } from "react";
import Modal from "../../components/Modal";
import IconeProduto from "./IconeProduto";
import { fmtQtd, fmtMoeda, TIPO_LABEL } from "./format";

const COR_TIPO = {
  entrada: "border-emerald-500 bg-emerald-500/15 text-emerald-400",
  venda: "border-red-500 bg-red-500/15 text-red-400",
  consumo: "border-amber-500 bg-amber-500/15 text-amber-400",
  transferencia: "border-roxo-700 bg-roxo-700/15 text-roxo-400",
};

const TIPOS = ["venda", "transferencia", "entrada", "consumo"];

// Pedido chega na câmara e o freezer só cresce por transferência, então nesses
// dois o local é fixo; venda e consumo podem sair de qualquer um.
const localDoTipo = (tipo, saida) => tipo === "entrada" ? "camara_fria" : tipo === "transferencia" ? "freezer" : saida;

/**
 * Modal de movimentação individual de um produto: venda, transferência da
 * câmara, entrada ou consumo, com stepper de quantidade
 * (sempre de 1 em 1) e um campo de pessoa que só aparece pro consumo.
 * Estado do formulário é local — a cada abertura (produto novo) ele
 * reseta pro tipo inicial recebido.
 *
 * @param {boolean} open
 * @param {object|null} produto - produto alvo (null enquanto fechado/animando saída);
 * @param {"entrada"|"venda"|"consumo"|"transferencia"} tipoInicial - tipo pré-selecionado ao abrir
 * @param {number|null} quantidadeInicial - já vem preenchida ao resolver uma pendência
 * @param {"freezer"|"camara_fria"} localInicial - de onde a venda/consumo sai, pré-selecionado
 * @param {(produto: object) => void} onEditar - abre a edição do produto
 * @param {() => void} onClose
 * @param {(produto: object, dados: {tipo: string, local: string, quantidade: number, pessoa: string, obs: string}) => Promise<boolean>} onSubmit
 *   Registra a movimentação (Supabase + estado global). Retorna se deu certo — só fecha o modal em caso de sucesso.
 */
export default function ModalMovimentacao({ open, produto, tipoInicial = "venda", quantidadeInicial = null, localInicial = "freezer", onClose, onSubmit, onEditar }) {
  const [tipoMov, setTipoMov] = useState(tipoInicial);
  const [quantidade, setQuantidade] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [obs, setObs] = useState("");
  const [saida, setSaida] = useState("freezer");
  const [salvando, setSalvando] = useState(false);

  // Reseta o formulário quando o modal abre — ajustado durante o render
  // (padrão recomendado pelo React pra isso) em vez de um useEffect.
  const [abertoAntes, setAbertoAntes] = useState(false);
  if (open && !abertoAntes) {
    setAbertoAntes(true);
    setTipoMov(tipoInicial);
    setSaida(localInicial);
    setQuantidade(quantidadeInicial ? String(quantidadeInicial) : "");
    setPessoa("");
    setObs("");
  } else if (!open && abertoAntes) {
    setAbertoAntes(false);
  }

  // Stepper de quantidade (+/-) — sempre de 1 em 1
  function adjQuantidade(delta) {
    const atual = parseFloat(String(quantidade).replace(",", ".")) || 0;
    const novo = Math.max(0, atual + delta);
    setQuantidade(novo === 0 ? "" : String(novo));
  }

  // Avisa, não bloqueia: transferência lançada antes da contagem da câmara
  // legitimamente deixa o saldo negativo.
  const excedeCamara = tipoMov === "transferencia"
    && Number(quantidade) > Number(produto?.estoque_atual_camara || 0);

  async function registrar() {
    const qtd = parseFloat(String(quantidade).replace(",", "."));
    if (!qtd || qtd <= 0) return;
    setSalvando(true);
    const ok = await onSubmit(produto, { tipo: tipoMov, local: localDoTipo(tipoMov, saida), quantidade: qtd, pessoa, obs });
    setSalvando(false);
    if (ok) onClose();
  }

  return (
    <Modal open={open} onClose={onClose} align="bottom">
      {produto && (
        <div className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-sm mx-auto flex flex-col max-h-[92dvh]">
          <div className="flex items-center justify-between px-5 py-4 border-b border-cinza-800 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <IconeProduto p={produto} size={48} />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-cinza-50 leading-tight break-words">{produto.nome}</div>
                <div className="text-xs text-cinza-200 mt-1">
                  Freezer {fmtQtd(produto.estoque_atual, produto.unidade)} · Câmara {fmtQtd(produto.estoque_atual_camara, produto.unidade)}
                </div>
                <div className="text-xs text-cinza-300 mt-0.5">
                  {fmtMoeda(produto.preco) && <>{fmtMoeda(produto.preco)}/{produto.unidade} · </>}
                  <button onClick={() => onEditar(produto)} className="text-roxo-400 hover:underline py-2.5 -my-2.5">Editar produto</button>
                </div>
              </div>
            </div>
            <button onClick={onClose} aria-label="Fechar"
              className="self-start p-3 -m-3 text-cinza-200 hover:text-cinza-50 transition-colors text-xl leading-none">
              ✕
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5 flex flex-col gap-6">
            {/* Tipo */}
            <div className="grid grid-cols-2 gap-2.5">
              {TIPOS.map(t => (
                <button key={t} onClick={() => setTipoMov(t)}
                  className={`py-2.5 rounded-lg text-sm sm:text-xs font-semibold border transition-all
                    ${tipoMov === t ? COR_TIPO[t] : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
                  {TIPO_LABEL[t]}
                </button>
              ))}
            </div>

            {(tipoMov === "venda" || tipoMov === "consumo") && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-cinza-200 shrink-0">Sai de</span>
                {[["freezer", "Freezer"], ["camara_fria", "Câmara"]].map(([l, label]) => (
                  <button key={l} onClick={() => setSaida(l)}
                    className={`flex-1 py-2.5 sm:py-1.5 rounded-lg text-xs font-medium border transition-all
                      ${saida === l
                        ? "border-roxo-700 bg-roxo-700/13 text-roxo-400"
                        : "border-cinza-700 text-cinza-200 hover:border-cinza-600"}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Quantidade com stepper +/- */}
            <div>
              <label className="text-xs text-cinza-200">
                Quantidade ({produto.unidade})
              </label>
              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={() => adjQuantidade(-1)}
                  className="w-11 h-11 flex items-center justify-center rounded-xl border border-cinza-700 text-cinza-200 hover:border-cinza-500 hover:text-cinza-50 transition-colors text-lg font-bold shrink-0">
                  −
                </button>
                <input
                  type="number" inputMode="decimal" min="0" step="1"
                  value={quantidade} onChange={e => setQuantidade(e.target.value)}
                  placeholder="0" autoFocus
                  className={`flex-1 min-w-0 text-center bg-cinza-850 border rounded-xl px-3 py-2.5 text-sm font-semibold text-cinza-50 placeholder-cinza-350 outline-none transition-colors
                    ${excedeCamara ? "border-amber-500/60 focus:border-amber-500" : "border-cinza-700 focus:border-roxo-700"}`}
                />
                <button
                  onClick={() => adjQuantidade(1)}
                  className="w-11 h-11 flex items-center justify-center rounded-xl border border-cinza-700 text-cinza-200 hover:border-cinza-500 hover:text-cinza-50 transition-colors text-lg font-bold shrink-0">
                  +
                </button>
              </div>
              {tipoMov === "transferencia" && (
                <div className={`mt-2 text-xs ${excedeCamara ? "text-amber-400" : "text-cinza-350"}`}>
                  Disponível na câmara: {fmtQtd(produto.estoque_atual_camara, produto.unidade)}
                  {excedeCamara && " · a câmara vai ficar negativa"}
                </div>
              )}
            </div>

            {/* Pessoa — só para consumo */}
            {tipoMov === "consumo" && (
              <div>
                <label className="text-xs text-cinza-200">Pessoa</label>
                <input
                  type="text" value={pessoa} onChange={e => setPessoa(e.target.value)}
                  placeholder="Nome (opcional)"
                  className="mt-2 w-full bg-cinza-850 border border-cinza-700 rounded-lg px-3 py-2.5 text-sm text-cinza-50 placeholder-cinza-350 outline-none focus:border-roxo-700 transition-colors"
                />
              </div>
            )}

            {/* Observação */}
            <div>
              <label className="text-xs text-cinza-200">Observação</label>
              <input
                type="text" value={obs} onChange={e => setObs(e.target.value)}
                placeholder="Opcional"
                className="mt-2 w-full bg-cinza-850 border border-cinza-700 rounded-lg px-3 py-2.5 text-sm text-cinza-50 placeholder-cinza-350 outline-none focus:border-roxo-700 transition-colors"
              />
            </div>
          </div>

          <div className="px-5 py-3 sm:py-4 border-t border-cinza-800 shrink-0 flex gap-2">
            <button onClick={onClose}
              className="flex-1 py-2.5 sm:py-2 rounded-lg text-sm sm:text-xs font-semibold border border-cinza-700 text-cinza-200 hover:border-cinza-600 transition-colors">
              Cancelar
            </button>
            <button onClick={registrar} disabled={salvando || !quantidade || Number(quantidade) <= 0}
              className="flex-1 py-2.5 sm:py-2 bg-roxo-700 hover:bg-roxo-600 disabled:opacity-50 rounded-lg text-sm sm:text-xs font-semibold text-white transition-colors">
              {salvando ? "Salvando..." : "Registrar"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
