// ─────────────────────────────────────────────
//  services/registro.js — Registro do caminho de cada mensagem
// ─────────────────────────────────────────────

const { supabase } = require("./supabase");

const DIAS_GUARDADO = 14;
const MAX_LETRAS = 1500;

function lerAparelho(userAgent = "") {
  const sistema = /iPhone|iPad/.test(userAgent) ? "iPhone" : /Android/.test(userAgent) ? "Android" : "Computador";
  const versao = userAgent.match(/(?:CPU (?:iPhone )?OS|Android) ([\d_.]+)/)?.[1]?.replace(/_/g, ".");
  const navegador = userAgent.match(/(Edg|CriOS|Chrome|Firefox|Version)\/(\d+)/);
  return [sistema, versao, navegador && `${navegador[1] === "Version" ? "Safari" : navegador[1]} ${navegador[2]}`].filter(Boolean).join(" ");
}

// Foto e áudio não vão para o registro: só o tamanho, que já diz se veio vazio.
function resumir(valor) {
  if (typeof valor === "string") return valor.length > MAX_LETRAS ? `${valor.slice(0, MAX_LETRAS)}…` : valor;
  if (!valor || typeof valor !== "object") return valor;
  if (Array.isArray(valor)) return valor.slice(0, 20).map(resumir);
  return Object.fromEntries(Object.entries(valor).map(([k, v]) => (k === "base64" ? ["bytes", Math.round(String(v).length * 0.75)] : [k, resumir(v)])));
}

// Nunca lança nem faz esperar: um defeito no registro não pode derrubar o chat.
async function registrar({ aparelho, etapa, dados, erro, ms }) {
  try {
    const { error } = await supabase.from("registro_uso").insert({ aparelho, etapa, dados: resumir(dados) || {}, erro: erro ? String(erro).slice(0, 500) : null, ms });
    if (error) console.error("Registro não gravado:", error.message);
  } catch (err) {
    console.error("Registro não gravado:", err.message);
  }
}

// Anota o que entrou e o que saiu da rota, sem a rota saber.
const registrarRota = etapa => (req, res, next) => {
  const inicio = Date.now(), responder = res.json.bind(res);
  res.json = corpo => {
    registrar({
      aparelho: lerAparelho(req.headers["user-agent"]), etapa, dados: { entrou: req.body, saiu: corpo },
      erro: res.statusCode >= 400 ? corpo?.erro || corpo?.error || `código ${res.statusCode}` : null, ms: Date.now() - inicio,
    });
    return responder(corpo);
  };
  next();
};

async function handleRegistrar(req, res) {
  const { etapa, dados, erro } = req.body || {};
  if (typeof etapa !== "string" || !etapa) return res.status(400).json({ erro: "etapa obrigatória" });
  await registrar({ aparelho: lerAparelho(req.headers["user-agent"]), etapa: `tela: ${etapa.slice(0, 60)}`, dados, erro });
  res.json({ ok: true });
}

async function handleListarRegistro(req, res) {
  const { data, error } = await supabase.from("registro_uso").select("criado_em, aparelho, etapa, dados, erro, ms").order("id", { ascending: false }).limit(150);
  if (error) {
    const semTabela = ["PGRST205", "42P01"].includes(error.code);
    return res.status(500).json({ erro: semTabela ? "Falta rodar o script 017 no Supabase." : error.message });
  }
  res.json(data.reverse());
}

async function limparRegistroAntigo() {
  const limite = new Date(Date.now() - DIAS_GUARDADO * 864e5).toISOString();
  const { error } = await supabase.from("registro_uso").delete().lt("criado_em", limite);
  // A tabela é opcional: sem ela, a limpeza dos outros logs segue normal.
  if (error && !["PGRST205", "42P01"].includes(error.code)) throw error;
}

module.exports = { registrar, registrarRota, handleRegistrar, handleListarRegistro, limparRegistroAntigo, lerAparelho, resumir };
