import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";
import { useHeader } from "../../contexts/useHeader";
import { fmtQtd } from "./format";
import AbaEstoque from "./AbaEstoque";
import AbaHistorico from "./AbaHistorico";
import AbaFinanceiro from "./AbaFinanceiro";
import AbaProdutos from "./AbaProdutos";
import MenuLancar from "./MenuLancar";
import ModalMovimentacao from "./ModalMovimentacao";
import ModalEditarProduto from "./ModalEditarProduto";
import ModalNovoProduto from "./ModalNovoProduto";
import ModalGerenciar from "./ModalGerenciar";
import ModalContagem from "./ModalContagem";
import ModalFaltantes from "./ModalFaltantes";
import ModalLancamento from "./ModalLancamento";

/**
 * Página de Estoque (câmara/freezer de polpas). Orquestra o carregamento
 * de produtos/movimentações e todas as operações que gravam no Supabase;
 * cada modal (Movimentação, Editar, Novo produto, Gerenciar, Contagem,
 * Faltantes) é um componente à parte em ./Estoque/ que só cuida do
 * próprio formulário e chama de volta uma função `on*` daqui quando
 * precisa persistir algo. Ver os comentários de cada arquivo pra mais
 * detalhes de responsabilidade.
 */
export default function Estoque() {
  const { setCfg } = useHeader();
  const [produtos, setProdutos] = useState([]);
  const [movs, setMovs] = useState([]);
  const [lancamentos, setLancamentos] = useState([]);
  const [categoriasDespesa, setCategoriasDespesa] = useState([]);
  const [aba, setAba] = useState("estoque");
  const [local, setLocal] = useState("freezer"); // só a aba Estoque é separada por local
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // Modal de movimentação/edição: precisa lembrar o produto-alvo mesmo
  // depois de "fechado", pra não piscar vazio durante a animação de saída
  // do Modal (~200ms) — daí o par modal/modalConteudo em vez de um único
  // estado.
  const [modal, setModal] = useState(null); // { tipo: "mov" | "editar", produto, mov?, quantidade? } | null
  const [modalConteudo, setModalConteudo] = useState(null);
  if (modal && modal !== modalConteudo) setModalConteudo(modal);

  // { local, tipo } fica guardado ao fechar, para a janela não trocar de cara
  // durante a animação de saída. Mesma razão em qualPedido.
  const [modoGerenciar, setModoGerenciar] = useState(false);
  const [lote, setLote] = useState({ local: "freezer", tipo: "venda" });
  const [modoContagem, setModoContagem] = useState(false);
  const [modoNovoProduto, setModoNovoProduto] = useState(false);
  const [modoFaltantes, setModoFaltantes] = useState(false);
  const [qualPedido, setQualPedido] = useState("comprar");

  function abrirLote(tipo) {
    setLote({ tipo, local: tipo === "entrada" ? "camara_fria" : "freezer" });
    setModoGerenciar(true);
  }

  function abrirPedido(qual) {
    setQualPedido(qual);
    setModoFaltantes(true);
  }

  // A transferência abre com a quantidade pronta, mas ainda pede para
  // registrar: um toque sem querer não mexe no estoque.
  function resolverPendencia(produto, pend) {
    if (pend.acao === "comprar") return abrirPedido("comprar");
    setModal({
      tipo: "mov", produto, quantidade: pend.quantidade,
      mov: pend.acao === "transferir" ? "transferencia" : "entrada",
    });
  }

  // Mesmo par estado/conteúdo dos outros modais, pra não piscar vazio
  // durante a animação de saída. { lancamento: object|null } — lancamento
  // null significa "nova despesa".
  const [modalLancamento, setModalLancamento] = useState(null);
  const [modalLancConteudo, setModalLancConteudo] = useState(null);
  if (modalLancamento && modalLancamento !== modalLancConteudo) setModalLancConteudo(modalLancamento);

  function showToast(msg, ok = true) {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  }

  async function carregarProdutos() {
    const { data } = await supabase
      .from("estoque_produtos")
      .select("*")
      .eq("ativo", true)
      .order("nome");
    if (data) setProdutos(data);
  }

  async function carregarMovs() {
    const { data } = await supabase
      .from("estoque_movimentacoes")
      .select("*, produto:produto_id(nome, unidade, emoji, icone_url)")
      .order("criado_em", { ascending: false })
      .limit(300);
    if (data) setMovs(data);
  }

  // Em páginas: a API devolve no máximo 1000 linhas por vez, e um limite fixo
  // deixaria os meses antigos com lucro errado sem ninguém perceber.
  async function carregarLancamentos() {
    const PAGINA = 1000;
    const todos = [];
    for (let inicio = 0; ; inicio += PAGINA) {
      const { data, error } = await supabase
        .from("psh_lancamentos")
        .select("*, produto:produto_id(nome, unidade, emoji, icone_url)")
        .order("data", { ascending: false })
        .order("id")
        .range(inicio, inicio + PAGINA - 1);
      if (error) {
        showToast("Erro ao carregar o financeiro", false);
        return;
      }
      todos.push(...data);
      if (data.length < PAGINA) break;
    }
    setLancamentos(todos);
  }

  async function carregarCategoriasDespesa() {
    const { data } = await supabase
      .from("categorias")
      .select("nome")
      .eq("tipo", "psh_despesa")
      .order("nome");
    if (data) setCategoriasDespesa(data.map(c => c.nome));
  }

  useEffect(() => {
    (async () => {
      setLoading(true);
      await Promise.all([
        carregarProdutos(), carregarMovs(),
        carregarLancamentos(), carregarCategoriasDespesa(),
      ]);
      setLoading(false);
    })();

    // Voltou para o app: outro aparelho pode ter mexido no estoque.
    const aoVoltar = () => {
      if (document.visibilityState !== "visible") return;
      carregarProdutos(); carregarMovs(); carregarLancamentos();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const comAcoes = aba === "estoque" || aba === "historico";

  useEffect(() => {
    const somaKg = campo => produtos
      .filter(p => p.unidade === "kg")
      .reduce((s, p) => s + Number(p[campo] || 0), 0);
    setCfg({
      title: "Polpa SH",
      subtitle: `Freezer ${fmtQtd(somaKg("estoque_atual"), "kg")} · Câmara ${fmtQtd(somaKg("estoque_atual_camara"), "kg")}`,
      // Financeiro e Produtos são consulta: não têm o que lançar no estoque.
      right: comAcoes ? (
        <>
          <MenuLancar opcoes={[
            { icone: "📦", rotulo: "Chegou pedido", onClick: () => abrirLote("entrada") },
            { icone: "🔄", rotulo: "Transferir da câmara", onClick: () => abrirLote("transferencia") },
            { icone: "📋", rotulo: "Contar estoque", onClick: () => setModoContagem(true) },
            { icone: "🧾", rotulo: "Lista de pedido", onClick: () => abrirPedido("comprar") },
            { icone: "✨", rotulo: "Novo produto", onClick: () => setModoNovoProduto(true) },
          ]} />
          <button onClick={() => abrirLote("venda")}
            className="hidden sm:block text-xs font-semibold px-4 py-2 rounded-xl bg-roxo-700 border border-roxo-700 hover:bg-roxo-600 text-white transition-colors whitespace-nowrap">
            💰 Nova venda
          </button>
        </>
      ) : null,
      secondRow: (
        <div className="flex justify-between sm:justify-start sm:gap-7 md:px-2 -mb-2">
          {[["estoque", "Estoque"], ["historico", "Histórico"],
            ["financeiro", "Financeiro"], ["produtos", "Produtos"]].map(([a, label]) => (
            <button key={a} onClick={() => setAba(a)} data-testid={`aba-${a}`}
              className={`px-1 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap
                ${aba === a
                  ? "border-roxo-700 text-roxo-400"
                  : "border-transparent text-cinza-200 hover:text-cinza-50"}`}>
              {label}
            </button>
          ))}
        </div>
      ),
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [produtos, aba]);

  // Única porta de escrita do estoque. O banco grava a movimentação e soma ou
  // subtrai o saldo na mesma operação (migrations/013): mandar daqui o saldo já
  // calculado apagaria o que outro aparelho tivesse lançado no meio-tempo.
  // Saldo pode ficar negativo de propósito — é o que sinaliza que falta lançar
  // a transferência ou a entrada.
  async function gravarMovimentacoes(itens) {
    const { data, error } = await supabase.rpc("psh_registrar_movimentacoes", { p_itens: itens });
    if (error) {
      showToast(error.code === "PGRST202"
        ? "Falta rodar o script 013 no Supabase"
        : "Erro ao registrar. Nada foi gravado.", false);
      return false;
    }
    const porId = Object.fromEntries((data || []).map(p => [p.id, p]));
    setProdutos(prev => prev.map(p => porId[p.id] || p));
    carregarMovs();
    // Venda e entrada viram lançamento financeiro pelo trigger do banco.
    if (itens.some(i => i.tipo === "venda" || i.tipo === "entrada")) carregarLancamentos();
    return true;
  }

  // ── Movimentação individual (ModalMovimentacao) ──────────────────
  async function registrarMovimentacao(produto, { tipo, local, quantidade, pessoa, obs }) {
    const ok = await gravarMovimentacoes([{
      produto_id: produto.id,
      tipo,
      quantidade,
      local,
      pessoa: tipo === "consumo" ? pessoa : null,
      observacao: obs,
    }]);
    if (!ok) return false;

    const qtd = fmtQtd(quantidade, produto.unidade);
    showToast(tipo === "transferencia" ? `🔄 +${qtd} transferido da câmara`
      : tipo === "entrada" ? `+${qtd} adicionado`
      : `−${qtd} registrado`);
    return true;
  }

  // ── Editar produto (ModalEditarProduto) ──────────────────────────
  async function salvarEdicao(produto, updates) {
    const { error } = await supabase.from("estoque_produtos").update(updates).eq("id", produto.id);
    if (error) {
      showToast("Erro ao salvar", false);
      return false;
    }
    setProdutos(prev => prev.map(x => x.id === produto.id ? { ...x, ...updates } : x));
    showToast("Produto atualizado");
    return true;
  }

  // Desativa em vez de excluir (mesma convenção de "ativo" usada no resto do
  // projeto, ex: encerrar semestre em faculdade_aulas) — preserva o
  // histórico de movimentações em vez de apagar tudo via cascade.
  async function removerProduto(produto) {
    const { error } = await supabase.from("estoque_produtos").update({ ativo: false }).eq("id", produto.id);
    if (error) {
      showToast("Erro ao remover produto", false);
      return false;
    }
    setProdutos(prev => prev.filter(x => x.id !== produto.id));
    showToast("Produto removido");
    return true;
  }

  // ── Novo produto (ModalNovoProduto) ──────────────────────────────
  async function criarProduto(dados) {
    const { data, error } = await supabase.from("estoque_produtos").insert(dados).select().single();
    if (error) {
      showToast("Erro ao criar produto", false);
      return false;
    }
    setProdutos(prev => [...prev, data].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    showToast("Produto criado");
    return true;
  }

  // ── Gerenciar em lote (ModalGerenciar) ───────────────────────────
  // localAlvo vem do toggle interno do modal (independente do toggle da
  // página) — é assim que dá pra lançar uma entrada grande na câmara fria
  // sem precisar trocar a aba "Estoque" pra câmara fria antes.
  async function registrarGerenciar(tipo, itens, cliente, localAlvo) {
    const itensAtivos = produtos.filter(p => (itens[p.id] || 0) > 0);
    if (itensAtivos.length === 0) return false;

    const ok = await gravarMovimentacoes(itensAtivos.map(p => ({
      produto_id: p.id,
      tipo,
      quantidade: itens[p.id],
      local: localAlvo,
      pessoa: tipo === "venda" ? cliente : null,
    })));
    if (!ok) return false;

    if (tipo === "transferencia") {
      showToast(`🔄 ${itensAtivos.length} sabor(es) transferido(s) da câmara`);
      return true;
    }

    const totalR = tipo === "venda"
      ? itensAtivos.reduce((s, p) => s + (itens[p.id] * (p.preco || 0)), 0)
      : 0;
    const acao = tipo === "venda" ? "vendido(s)" : "recebido(s)";
    showToast(`${itensAtivos.length} produto(s) ${acao}${totalR > 0 ? ` · R$ ${totalR.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}`);
    return true;
  }

  // ── Contagem de estoque (ModalContagem) ──────────────────────────
  // Atende tanto a aba de formulário quanto a de texto — ambas já chegam
  // aqui com a mesma forma { produto, novoVal }[], já filtrada só pelo
  // que de fato mudou.
  async function salvarContagem(alterados, localAlvo) {
    const ok = await gravarMovimentacoes(alterados.map(({ produto, novoVal }) => ({
      produto_id: produto.id,
      tipo: "contagem",
      quantidade: novoVal,
      local: localAlvo,
    })));
    if (!ok) return;

    showToast(`${alterados.length} produto${alterados.length > 1 ? "s" : ""} atualizado${alterados.length > 1 ? "s" : ""}`);
  }

  // ── Financeiro do PSH (AbaFinanceiro / ModalLancamento) ──────────
  // Vendas e compras não são criadas aqui: um trigger no banco gera o
  // lançamento a partir da movimentação de estoque (ver
  // migrations/010_psh_financeiro.sql). Por isso todo caminho que grava
  // movimentação passa por gravarMovimentacoes(), que recarrega os
  // lançamentos em vez de montar a linha otimisticamente — só o banco sabe o valor final.
  async function salvarLancamento(dados) {
    if (modalLancamento?.lancamento) {
      const l = modalLancamento.lancamento;
      const updates = { ...dados };
      // Corrigir o valor de um lançamento automático o "congela": sem essa
      // marca, um recálculo futuro de preço sobrescreveria a correção.
      if (l.movimentacao_id && Number(dados.valor) !== Number(l.valor)) updates.editado = true;

      const { error } = await supabase.from("psh_lancamentos").update(updates).eq("id", l.id);
      if (error) {
        showToast("Erro ao salvar lançamento", false);
        return false;
      }
      setLancamentos(prev => prev.map(x => x.id === l.id ? { ...x, ...updates } : x));
      showToast("Lançamento atualizado");
      return true;
    }

    const { data, error } = await supabase
      .from("psh_lancamentos")
      .insert({ ...dados, tipo: "despesa" })
      .select("*, produto:produto_id(nome, unidade, emoji, icone_url)")
      .single();
    if (error) {
      showToast("Erro ao lançar despesa", false);
      return false;
    }
    setLancamentos(prev => [data, ...prev]);
    showToast("Despesa lançada");
    return true;
  }

  async function excluirLancamento(l) {
    const { error } = await supabase.from("psh_lancamentos").delete().eq("id", l.id);
    if (error) {
      showToast("Erro ao excluir", false);
      return false;
    }
    setLancamentos(prev => prev.filter(x => x.id !== l.id));
    showToast("Lançamento excluído");
    return true;
  }

  // A aba trabalha com a visão do local, que troca os campos de saldo; as
  // janelas precisam do produto como está no banco.
  const original = p => produtos.find(x => x.id === p.id) || p;

  return (
    <div className="flex flex-col h-full">

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-[100] w-max max-w-[calc(100vw-2rem)] text-center px-5 py-2.5 rounded-xl text-sm font-medium shadow-xl pointer-events-none
          ${toast.ok ? "bg-emerald-500 text-white" : "bg-red-500 text-white"}`}>
          {toast.msg}
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-cinza-350 text-sm">
          Carregando...
        </div>
      ) : aba === "estoque" ? (
        <AbaEstoque
          produtos={produtos}
          local={local}
          onTrocarLocal={setLocal}
          onAbrir={p => setModal({ tipo: "mov", produto: original(p) })}
          onResolver={(p, pend) => resolverPendencia(original(p), pend)}
        />
      ) : aba === "historico" ? (
        <AbaHistorico movs={movs} />
      ) : aba === "financeiro" ? (
        <AbaFinanceiro
          lancamentos={lancamentos}
          onNovaDespesa={() => setModalLancamento({ lancamento: null })}
          onEditar={l => setModalLancamento({ lancamento: l })}
        />
      ) : (
        <AbaProdutos
          onNovo={() => setModoNovoProduto(true)}
          produtos={produtos}
          onEditar={produto => setModal({ tipo: "editar", produto })}
        />
      )}

      {/* No celular a venda fica embaixo, ao alcance do polegar. */}
      {comAcoes && !loading && (
        <div className="sm:hidden shrink-0 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] border-t border-cinza-800 bg-cinza-950">
          <button onClick={() => abrirLote("venda")}
            className="w-full py-2.5 rounded-xl bg-roxo-700 active:bg-roxo-600 text-white text-sm font-semibold">
            💰 Nova venda
          </button>
        </div>
      )}

      <ModalMovimentacao
        open={modal?.tipo === "mov"}
        produto={modalConteudo?.tipo === "mov" ? modalConteudo.produto : null}
        tipoInicial={modalConteudo?.mov || "venda"}
        quantidadeInicial={modalConteudo?.quantidade}
        localInicial={local}
        onEditar={produto => setModal({ tipo: "editar", produto })}
        onClose={() => setModal(null)}
        onSubmit={registrarMovimentacao}
      />

      <ModalEditarProduto
        open={modal?.tipo === "editar"}
        produto={modalConteudo?.tipo === "editar" ? modalConteudo.produto : null}
        onClose={() => setModal(null)}
        onSalvar={salvarEdicao}
        onRemover={removerProduto}
        showToast={showToast}
      />

      <ModalNovoProduto
        open={modoNovoProduto}
        onClose={() => setModoNovoProduto(false)}
        onCriar={criarProduto}
        showToast={showToast}
      />

      <ModalGerenciar
        open={modoGerenciar}
        produtos={produtos}
        localInicial={lote.local}
        tipoInicial={lote.tipo}
        onClose={() => setModoGerenciar(false)}
        onSubmit={registrarGerenciar}
      />

      <ModalContagem
        open={modoContagem}
        produtos={produtos}
        localInicial={local}
        onClose={() => setModoContagem(false)}
        onSalvar={salvarContagem}
      />

      <ModalFaltantes
        open={modoFaltantes}
        produtos={produtos}
        qualInicial={qualPedido}
        onClose={() => setModoFaltantes(false)}
        showToast={showToast}
      />

      <ModalLancamento
        open={!!modalLancamento}
        lancamento={modalLancConteudo?.lancamento || null}
        categorias={categoriasDespesa}
        onClose={() => setModalLancamento(null)}
        onSalvar={salvarLancamento}
        onExcluir={excluirLancamento}
      />
    </div>
  );
}
