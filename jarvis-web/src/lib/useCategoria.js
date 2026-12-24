import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { contaDe, ehGanho } from "./financas";
import { idsDaCompra, lerParcela } from "./previsao";

/**
 * Troca de categoria de um lançamento ou de uma conta planejada, com desfazer.
 * Todas as parcelas da mesma compra mudam juntas.
 *
 * @param {object[]} todos - lançamentos carregados na tela
 * @param {Function} setTodos
 * @param {(p: object) => Promise<boolean>} [salvarPlanejada] - de `usePrevisoes`
 */
export function useCategoria({ todos, setTodos, salvarPlanejada }) {
  const [alvo, setAlvo] = useState(null);
  const [feito, setFeito] = useState(null); // { texto, desfazer? }, o aviso depois da troca

  useEffect(() => {
    if (!feito) return;
    const t = setTimeout(() => setFeito(null), 6000);
    return () => clearTimeout(t);
  }, [feito]);

  function abrirGasto(g, ids = idsDaCompra(todos, g)) {
    const p = lerParcela(g);
    setAlvo({ nome: p ? p.nome : g.descricao, valor: g.valor, detalhe: [p ? `${p.numero} de ${p.total}` : g.data, contaDe(g)].join(" · "), categoria: g.categoria, ganho: ehGanho(g), ids });
  }

  // Conta da previsão: a planejada muda no plano; a automática, no lançamento de onde ela saiu.
  function abrirConta(c) {
    if (c.planejada) {
      setAlvo({ nome: c.nome, valor: c.valor, detalhe: "conta planejada", categoria: c.categoria, ganho: c.tipo === "ganho", planejada: c.planejada });
      return;
    }
    const g = todos.find(x => x.id === c.gastoIds[0]);
    if (g) abrirGasto(g, c.tipo === "parcela" ? undefined : c.gastoIds);
  }

  // `mudancas`: { [categoria]: ids }. Uma ida ao banco por categoria.
  async function gravar(mudancas) {
    for (const [categoria, ids] of mudancas) {
      const { error } = await supabase.from("gastos").update({ categoria }).in("id", ids);
      if (error) return false;
      setTodos(l => l.map(g => (ids.includes(g.id) ? { ...g, categoria } : g)));
    }
    return true;
  }

  async function trocar(a, categoria) {
    if (categoria === a.categoria) { setAlvo(null); return true; }
    let ok, desfazer;
    if (a.planejada) {
      ok = await salvarPlanejada({ ...a.planejada, categoria });
      desfazer = () => salvarPlanejada(a.planejada);
    } else {
      const antes = new Map();
      for (const g of todos) if (a.ids.includes(g.id)) antes.set(g.categoria, [...(antes.get(g.categoria) || []), g.id]);
      ok = await gravar([[categoria, a.ids]]);
      desfazer = () => gravar(antes);
    }
    if (!ok) return false;
    setAlvo(null);
    setFeito({ texto: `${a.nome} agora é ${categoria}`, desfazer: async () => {
      setFeito({ texto: await desfazer() ? "Desfeito" : "Não consegui desfazer. Tente de novo." });
    } });
    return true;
  }

  return { alvo, feito, abrirGasto, abrirConta, trocar, fechar: () => setAlvo(null) };
}
