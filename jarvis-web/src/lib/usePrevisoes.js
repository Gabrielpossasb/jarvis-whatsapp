import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/**
 * Contas planejadas (tabela `previsoes`). A tela muda na hora; se o banco
 * recusar, só aquela conta volta a como estava e `avisar` é chamado.
 *
 * @param {(msg: string) => void} avisar
 */
export function usePrevisoes(avisar) {
  const [planejadas, setPlanejadas] = useState([]);
  const [situacao, setSituacao] = useState("carregando"); // "carregando" | "ok" | "sem_tabela" | "erro"

  async function carregar() {
    const { data, error } = await supabase.from("previsoes").select("*").order("criado_em");
    if (error) { setSituacao(["PGRST205", "42P01"].includes(error.code) ? "sem_tabela" : "erro"); return; }
    setPlanejadas(data);
    setSituacao("ok");
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { carregar(); }, []);

  const trocar = (id, nova) => setPlanejadas(l => {
    if (!nova) return l.filter(p => p.id !== id);
    return l.some(p => p.id === id) ? l.map(p => (p.id === id ? nova : p)) : [...l, nova];
  });

  async function gravar(id, nova, pedido) {
    const antes = planejadas.find(p => p.id === id);
    trocar(id, nova);
    const { error } = await pedido;
    if (!error) return true;
    trocar(id, antes);
    avisar("Não consegui salvar. Desfiz a mudança, tente de novo.");
    return false;
  }

  return {
    planejadas, situacao, carregar,
    salvar: p => gravar(p.id, p, supabase.from("previsoes").upsert(p)),
    excluir: p => gravar(p.id, null, supabase.from("previsoes").delete().eq("id", p.id)),
  };
}
