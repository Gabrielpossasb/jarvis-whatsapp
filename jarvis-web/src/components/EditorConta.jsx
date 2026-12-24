import { useState } from "react";
import { fmt } from "../lib/financas";
import { nomePeriodo } from "../lib/periodo";
import { CATEGORIA_ASSINATURAS, lerValor, mudarValor, valorInteiro, valorNoMes } from "../lib/previsao";

const CAMPO = "w-full min-w-0 bg-cinza-850 border border-cinza-700 rounded-xl px-3 py-2.5 text-cinza-50 placeholder-cinza-300 outline-none focus:border-roxo-700";
const PRINCIPAL = "py-2.5 px-4 rounded-xl text-sm font-semibold bg-roxo-700 hover:bg-roxo-600 text-white disabled:opacity-40";
const DISCRETO = "py-2.5 px-4 rounded-xl text-sm border border-cinza-700 text-cinza-100 hover:border-cinza-600";
const paraCampo = v => Number(v || 0).toFixed(2).replace(".", ",");

function Escolha({ opcoes, valor, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-1 p-1 bg-cinza-850 rounded-xl">
      {opcoes.map(([v, texto]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)} aria-pressed={valor === v}
          className={`py-2.5 px-2 rounded-lg text-xs font-medium ${valor === v ? "bg-cinza-700 text-cinza-50" : "text-cinza-200"}`}>{texto}</button>
      ))}
    </div>
  );
}

const NOVA = {
  fixa: { titulo: "Nova conta", sub: "Luz, aluguel, empréstimo…" },
  orcamento: { titulo: "Nova meta", sub: "Quanto você pretende gastar no mês" },
  ganho: { titulo: "Novo ganho", sub: "Quanto você espera receber no mês" },
};

function Moldura({ titulo, sub, onFechar, rodape, children }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo}
      className="bg-cinza-900 border border-cinza-700 rounded-2xl w-full max-w-md mx-auto flex flex-col max-h-[85dvh]">
      <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-cinza-800 shrink-0">
        <div className="min-w-0">
          <div className="text-base font-semibold text-cinza-50 break-words">{titulo}</div>
          {sub && <div className="text-xs text-cinza-300 mt-0.5">{sub}</div>}
        </div>
        <button onClick={onFechar} aria-label="Fechar" className="p-3 -m-3 text-cinza-200 hover:text-cinza-50 text-lg leading-none">✕</button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5 flex flex-col gap-6">{children}</div>
      {rodape && <div className="px-5 py-3 border-t border-cinza-800 shrink-0 flex flex-col">{rodape}</div>}
    </div>
  );
}

/**
 * Editar uma conta da previsão. Cada ação salva na hora.
 *
 * @param {object} conta - linha de `previsoes` (ou o modelo de `paraPlanejada`)
 * @param {boolean} gravada - já existe no banco
 * @param {string[]} pessoas - nomes já usados em outras divisões
 */
export function EditorConta({ conta: p, gravada, periodo, atual, pessoas, onSalvar, onExcluir, onFechar }) {
  const [texto, setTexto] = useState(() => paraCampo(valorInteiro(p, periodo) || p.valor));
  const [soNesteMes, setSoNesteMes] = useState(false);
  const [nome, setNome] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const mes = nomePeriodo(periodo).split(" ")[0].toLowerCase();
  const valor = lerValor(texto);
  const divisao = p.dividido_com || [];
  const inteiro = p.cortado ? Number(p.valor) : valorInteiro(p, periodo);
  const zerada = !p.cortado && p.ajustes?.[periodo] != null && Number(p.ajustes[periodo]) === 0;
  const ganho = p.tipo === "ganho", meta = p.tipo === "orcamento";
  const oque = ganho ? "ganho" : meta ? "meta" : "conta";
  const automatica = p.id.startsWith("fixa:");
  const nomes = [...new Set([...pessoas, ...divisao])];

  const dividir = lista => onSalvar({ ...p, dividido_com: lista });
  function incluir(e) {
    e.preventDefault();
    const n = nome.trim();
    if (n && !divisao.some(x => x.toLowerCase() === n.toLowerCase())) dividir([...divisao, n]);
    setNome("");
  }
  function alternarMes() {
    const ajustes = { ...p.ajustes };
    if (zerada) delete ajustes[periodo]; else ajustes[periodo] = 0;
    onSalvar({ ...p, ajustes });
  }

  return (
    <Moldura titulo={p.nome} sub={[p.categoria, p.dia_cobranca && `dia ${p.dia_cobranca}`].filter(Boolean).join(" · ")} onFechar={onFechar}>
      <div>
        <div className="text-xs text-cinza-200">{p.cortado ? "Cortado, você economiza" : divisao.length ? "Sua parte" : `Valor em ${mes}`}</div>
        <div className={`text-2xl font-semibold tabular-nums mt-1 ${p.cortado ? "text-emerald-400" : "text-cinza-50"}`}>
          {fmt(p.cortado ? valorNoMes({ ...p, cortado: false, ajustes: {}, inicio: null, fim: null }, periodo) : valorNoMes(p, periodo))}
        </div>
        {divisao.length > 0 && <div className="text-xs text-cinza-300 mt-1">{fmt(inteiro)} ÷ {divisao.length + 1} pessoas</div>}
        {!ganho && p.valor_antes != null && <div className="text-xs text-cinza-300 mt-1">Antes custava {fmt(p.valor_antes)}</div>}
        {p.nota && <div className="text-xs text-cinza-200 mt-2">{p.nota}</div>}
      </div>

      {!p.cortado && (
        <form className="flex flex-col gap-2.5" onSubmit={e => { e.preventDefault(); if (valor != null) onSalvar(mudarValor(p, periodo, valor, soNesteMes, atual)); }}>
          <label className="text-xs text-cinza-200" htmlFor="valor-conta">Mudar o valor{divisao.length > 0 && " inteiro da conta"}</label>
          <div className="flex gap-2.5">
            <input id="valor-conta" inputMode="decimal" value={texto} onChange={e => setTexto(e.target.value)} className={CAMPO} />
            <button type="submit" disabled={valor == null} className={PRINCIPAL}>Salvar</button>
          </div>
          <Escolha valor={soNesteMes} onChange={setSoNesteMes} opcoes={[[false, `De ${mes} em diante`], [true, `Só em ${mes}`]]} />
        </form>
      )}

      {!p.cortado && p.tipo === "fixa" && (
        <div>
          <div className="text-xs text-cinza-200 mb-2.5">Dividir com</div>
          <div className="flex flex-wrap gap-2 mb-2.5">
            {nomes.map(n => (
              <button key={n} onClick={() => dividir(divisao.includes(n) ? divisao.filter(x => x !== n) : [...divisao, n])} aria-pressed={divisao.includes(n)}
                className={`px-3 py-2 rounded-xl text-sm border ${divisao.includes(n) ? "border-roxo-700 bg-roxo-700/13 text-roxo-400" : "border-cinza-700 text-cinza-100"}`}>{n}</button>
            ))}
          </div>
          <form onSubmit={incluir} className="flex gap-2.5">
            <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Outra pessoa" aria-label="Nome da pessoa" maxLength={30} className={CAMPO} />
            <button type="submit" disabled={!nome.trim()} className={`${DISCRETO} disabled:opacity-40`}>Incluir</button>
          </form>
        </div>
      )}

      <div className="flex flex-col gap-2.5">
        {/* A meta de assinaturas não é um gasto: cortá-la contaria como economia. */}
        {!ganho && !(meta && p.categoria === CATEGORIA_ASSINATURAS) && (
          <button onClick={() => onSalvar({ ...p, cortado: !p.cortado })} className={p.cortado ? PRINCIPAL : DISCRETO}>
            {p.cortado ? "Desfazer corte" : "Cortar da previsão"}
          </button>
        )}
        {!p.cortado && <button onClick={alternarMes} className={DISCRETO}>{zerada ? `Voltar a contar em ${mes}` : `Não contar só em ${mes}`}</button>}
        {gravada && (confirmando ? (
          <div className="border border-cinza-700 rounded-xl p-3">
            <div className="text-sm text-cinza-100">{automatica ? "Apagar suas mudanças nesta conta? Ela volta a seguir o extrato." : `Excluir ${ganho ? "este" : "esta"} ${oque}? Não dá para desfazer.`}</div>
            <div className="flex gap-2.5 mt-3">
              <button onClick={() => setConfirmando(false)} className={`${DISCRETO} flex-1`}>Cancelar</button>
              <button onClick={onExcluir} className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-red-500 hover:bg-red-600 text-white">{automatica ? "Apagar" : "Excluir"}</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setConfirmando(true)} className="py-2 text-sm text-red-400">{automatica ? "Apagar minhas mudanças" : `Excluir ${oque}`}</button>
        ))}
      </div>
    </Moldura>
  );
}

/** Criar uma conta fixa ou um valor do dia a dia que ainda não aparece no extrato. */
export function NovaConta({ tipo, inicial, periodo, categorias, onSalvar, onFechar }) {
  const [f, setF] = useState({ nome: "", valor: "", categoria: "", dia: "", ...inicial });
  const opcoes = inicial?.categoria && !categorias.includes(inicial.categoria) ? [inicial.categoria, ...categorias] : categorias;
  const [soNesteMes, setSoNesteMes] = useState(false);
  const mes = nomePeriodo(periodo).split(" ")[0].toLowerCase();
  const valor = lerValor(f.valor), dia = f.dia === "" ? null : Number(f.dia);
  const pronto = f.nome.trim() && valor > 0 && f.categoria && (dia === null || (Number.isInteger(dia) && dia >= 1 && dia <= 31));
  const campo = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }), className: CAMPO });

  function salvar(e) {
    e.preventDefault();
    if (!pronto) return;
    onSalvar({
      id: crypto.randomUUID(), tipo, nome: f.nome.trim(), categoria: f.categoria, conta: null, valor, inicio: periodo, fim: soNesteMes ? periodo : null,
      ajustes: {}, dia_cobranca: dia, dividido_com: [], cortado: false, valor_antes: null, nota: null,
    });
  }

  return (
    <Moldura titulo={NOVA[tipo].titulo} sub={NOVA[tipo].sub} onFechar={onFechar}
      rodape={<button type="submit" form="nova-conta" disabled={!pronto} className={PRINCIPAL}>Adicionar</button>}>
      <form id="nova-conta" onSubmit={salvar} className="flex flex-col gap-4">
        <label className="text-xs text-cinza-200 flex flex-col gap-1.5">Nome<input {...campo("nome")} maxLength={60} /></label>
        <div className="flex gap-2.5">
          <label className="text-xs text-cinza-200 flex flex-col gap-1.5 flex-1 min-w-0">Valor<input {...campo("valor")} inputMode="decimal" placeholder="0,00" /></label>
          {tipo === "fixa" && <label className="text-xs text-cinza-200 flex flex-col gap-1.5 w-28">Dia (opcional)<input {...campo("dia")} inputMode="numeric" /></label>}
        </div>
        <label className="text-xs text-cinza-200 flex flex-col gap-1.5">Categoria
          <select {...campo("categoria")}><option value="">Escolha</option>{opcoes.map(c => <option key={c} value={c}>{c}</option>)}</select>
        </label>
        <Escolha valor={soNesteMes} onChange={setSoNesteMes} opcoes={[[false, `De ${mes} em diante`], [true, `Só em ${mes}`]]} />
      </form>
    </Moldura>
  );
}
