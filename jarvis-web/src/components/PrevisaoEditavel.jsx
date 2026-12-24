import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { paraPlanejada } from "../lib/previsao";
import { EditorConta, NovaConta } from "./EditorConta";
import Modal from "./Modal";

/**
 * Janela de edição da previsão. `children` recebe as ações, ou null enquanto a
 * tabela `previsoes` não estiver disponível (a previsão continua só leitura).
 *
 * @param {object} previsoes - retorno de `usePrevisoes`
 * @param {(edicao: {abrir: Function, nova: (tipo: string, inicial?: object) => void, cortes: object[]} | null) => JSX.Element} children
 */
export default function PrevisaoEditavel({ previsoes, periodo, atual, children }) {
  const { planejadas, situacao, salvar, excluir, carregar } = previsoes;
  const [aberto, setAberto] = useState(null); // { conta } | { nova: tipo }
  const [conteudo, setConteudo] = useState(null);
  const [categorias, setCategorias] = useState([]);
  if (aberto && aberto !== conteudo) setConteudo(aberto);
  const fechar = () => setAberto(null);

  useEffect(() => {
    supabase.from("categorias").select("nome, tipo").in("tipo", ["gasto", "ganho"]).order("nome").then(({ data }) => setCategorias(data || []));
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const esc = e => { if (e.key === "Escape") setAberto(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);

  const edicao = situacao === "ok" ? {
    abrir: c => setAberto({ conta: paraPlanejada(c) }),
    nova: (tipo, inicial) => setAberto({ nova: tipo, inicial }),
    cortes: planejadas.filter(p => p.cortado),
  } : null;
  const salva = conteudo?.conta && planejadas.find(p => p.id === conteudo.conta.id);

  return (
    <>
      {situacao === "sem_tabela" && <p className="text-xs text-cinza-200 bg-cinza-900 border border-cinza-800 rounded-2xl px-4 py-3">Para editar a previsão, falta criar a tabela no Supabase. Por enquanto ela usa só os seus extratos.</p>}
      {situacao === "erro" && (
        <p className="text-xs text-cinza-200 bg-cinza-900 border border-cinza-800 rounded-2xl px-4 py-3">Não consegui carregar suas contas planejadas, então a previsão está incompleta.
          <button onClick={carregar} className="ml-2 text-roxo-400">Tentar de novo</button></p>
      )}
      {children(edicao)}
      <Modal open={!!aberto} onClose={fechar} align="bottom">
        {conteudo?.nova && <NovaConta tipo={conteudo.nova} inicial={conteudo.inicial} periodo={periodo}
          categorias={categorias.filter(c => c.tipo === (conteudo.nova === "ganho" ? "ganho" : "gasto")).map(c => c.nome)} onFechar={fechar}
          onSalvar={async p => { if (await salvar(p)) fechar(); }} />}
        {conteudo?.conta && <EditorConta key={conteudo.conta.id + periodo} conta={salva || conteudo.conta} gravada={!!salva} periodo={periodo} atual={atual}
          pessoas={[...new Set(planejadas.flatMap(p => p.dividido_com || []))]} onSalvar={salvar} onFechar={fechar}
          onExcluir={async () => { if (await excluir(salva)) fechar(); }} />}
      </Modal>
    </>
  );
}
