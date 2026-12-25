// ─────────────────────────────────────────────
//  src/lib/ditado.js — transcrição ao vivo pelo reconhecimento de voz do navegador
// ─────────────────────────────────────────────

const Reconhecedor = typeof window !== "undefined"
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : undefined;
const ehAndroid = /Android/i.test(navigator.userAgent);
// No iPhone a API existe, mas não funciona no app instalado na tela de início.
export const ehIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export const ditadoDisponivel = !!Reconhecedor && !ehIOS;

const MAX_SILENCIOS = 3;
const ESPERA_INICIO_MS = 4000;
const ESPERA_FIM_MS = 2000;

const juntar = (...partes) => partes.map(p => p.trim()).filter(Boolean).join(" ");

// Chama onTexto a cada palavra reconhecida e onFim uma única vez, com
// { texto, erro }. `erro` é o código da API ("not-allowed", "network"...) ou
// "sem-resposta" quando o navegador tem a API mas ela nunca começa, ou
// "sem-texto" quando ela abre e não devolve palavra nenhuma. onInicio
// avisa que o microfone abriu; onFala(true|false), se há alguém falando.
export function iniciarDitado({ onTexto, onFim, onInicio, onFala }) {
  let rec = null;
  let ativo = true;
  let encerrado = false;
  let confirmado = "";
  let sessao = "";
  let silencios = 0;
  let relogio = null;
  let iniciou = false;

  function encerrar(erro = null) {
    if (encerrado) return;
    encerrado = true;
    ativo = false;
    clearTimeout(relogio);
    onFim({ texto: juntar(confirmado, sessao), erro });
  }

  // Alguns navegadores têm a API e nunca respondem. Enquanto o pedido de
  // permissão está na tela, porém, a demora é da pessoa: continua esperando.
  function vigiarInicio() {
    relogio = setTimeout(async () => {
      const permissao = await navigator.permissions?.query({ name: "microphone" }).catch(() => null);
      if (encerrado || !ativo || iniciou) return;
      if (permissao?.state === "prompt") return vigiarInicio();
      encerrar("sem-resposta");
      rec.abort();
    }, ESPERA_INICIO_MS);
  }

  function abrir() {
    iniciou = false;
    let erroFatal = null;
    rec = new Reconhecedor();
    rec.lang = "pt-BR";
    rec.interimResults = true;
    // No Android o modo contínuo repete frases já ditas. Uma frase por vez,
    // reabrindo ao final, dá o mesmo efeito sem duplicar.
    rec.continuous = !ehAndroid;

    rec.onstart = () => {
      iniciou = true;
      if (ativo) clearTimeout(relogio);
      if (!encerrado) onInicio?.();
    };
    rec.onspeechstart = () => { if (!encerrado) onFala?.(true); };
    rec.onspeechend = () => { if (!encerrado) onFala?.(false); };
    rec.onresult = e => {
      if (encerrado) return;
      sessao = juntar(...Array.from(e.results, r => r[0].transcript));
      if (sessao) silencios = 0;
      onFala?.(true);
      onTexto(juntar(confirmado, sessao));
    };
    rec.onerror = e => {
      if (e.error !== "no-speech" && e.error !== "aborted") erroFatal = e.error;
    };
    rec.onend = () => {
      if (encerrado) return;
      if (erroFatal) return encerrar(erroFatal);
      onFala?.(false);
      if (!sessao) silencios++;
      confirmado = juntar(confirmado, sessao);
      sessao = "";
      // Abriu, a pessoa teve tempo de falar e não veio nada: em alguns aparelhos
      // é sempre assim. Desiste logo, para quem chamou gravar de outro jeito.
      if (ativo && !confirmado) return encerrar("sem-texto");
      if (ativo && silencios < MAX_SILENCIOS) abrir();
      else encerrar();
    };

    clearTimeout(relogio);
    vigiarInicio();
    try {
      rec.start();
    } catch {
      encerrar("sem-resposta");
    }
  }

  abrir();

  return {
    parar() {
      if (encerrado) return;
      ativo = false;
      clearTimeout(relogio);
      relogio = setTimeout(() => encerrar(), ESPERA_FIM_MS);
      rec.stop();
    },
    cancelar() {
      encerrado = true;
      ativo = false;
      clearTimeout(relogio);
      rec.abort();
    },
  };
}
