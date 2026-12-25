import { api } from "./api";

/**
 * Anota no registro de uso o que só a tela sabe (microfone, transcrição ao vivo).
 * Copiado em Configurações para investigar falhas. Nunca atrapalha quem chama.
 *
 * @param {string} etapa
 * @param {object} [dados]
 * @param {string} [erro]
 */
export function registrar(etapa, dados = {}, erro = null) {
  const instalado = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  api("/api/registro", { method: "POST", body: JSON.stringify({ etapa, dados: { ...dados, instalado }, erro }) }).catch(() => {});
}

const hora = iso => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Registro em texto corrido, do mais antigo para o mais novo. */
export const registroEmTexto = linhas => linhas.map(l =>
  `[${hora(l.criado_em)}] ${l.aparelho || "?"} | ${l.etapa}${l.ms != null ? ` (${l.ms} ms)` : ""}${l.erro ? ` | ERRO: ${l.erro}` : ""}\n  ${JSON.stringify(l.dados)}`).join("\n");
