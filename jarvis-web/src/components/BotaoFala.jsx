import { useRef } from "react";

const TOQUE_CURTO_MS = 350;
const CANCELA_PX = 110;
const TRAVA_PX = 70;

const camada = visivel => `absolute inset-0 m-auto w-6 h-6 transition duration-200 ${visivel ? "opacity-100 scale-100 rotate-0" : "opacity-0 scale-50 rotate-45"}`;

/**
 * Botão redondo do chat, com os gestos do WhatsApp. Com texto escrito, envia.
 * Vazio, grava: segurar e soltar envia; toque curto ou arrastar para cima
 * trava, para falar sem segurar; arrastar para a esquerda cancela.
 *
 * Grava desde o primeiro instante do toque. Esperar para saber se era toque ou
 * segurada fazia o botão parecer travado e comia o começo da frase.
 *
 * @param {object} fala - o que devolve `useFala`
 * @param {boolean} temTexto
 * @param {() => void} onEnviar
 * @param {boolean} ocupado - esperando a resposta do JARVIS
 */
export default function BotaoFala({ fala, temTexto, onEnviar, ocupado }) {
  const raiz = useRef(null);
  const toque = useRef(null); // { x, y, quando } enquanto o dedo está no botão
  const { fase } = fala;
  const segurando = fase === "segurando";
  const envia = temTexto || fase === "travado";
  const processando = fase === "processando" || fase === "arrumando";

  // Segue o dedo direto no estilo: passar por estado a cada pixel engasga.
  const seguir = (x, y) => {
    const alvo = raiz.current?.closest("[data-barra-fala]");
    alvo?.style.setProperty("--fala-x", `${x}px`);
    alvo?.style.setProperty("--fala-y", `${y}px`);
    alvo?.style.setProperty("--fala-some", String(Math.max(0, 1 + x / CANCELA_PX)));
  };
  const largar = () => { toque.current = null; seguir(0, 0); };

  function acionar() {
    if (fase === "travado") fala.concluir("enviar");
    else if (temTexto) onEnviar();
    else { fala.comecar(); fala.travar(); }
  }

  function aoDescer(e) {
    if (e.button !== 0 || ocupado || processando) return;
    if (envia) { toque.current = { envia: true }; return; }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sem captura, só perde o arraste */ }
    toque.current = { x: e.clientX, y: e.clientY, quando: performance.now() };
    fala.comecar();
  }

  function aoMover(e) {
    const t = toque.current;
    if (!t || t.envia || !segurando) return;
    const x = Math.min(0, e.clientX - t.x), y = Math.min(0, e.clientY - t.y);
    // Só um eixo por vez: na diagonal, vale para onde o dedo foi mais.
    const paraOLado = -x > -y;
    if (paraOLado && -x > CANCELA_PX) { largar(); navigator.vibrate?.([10, 40, 10]); fala.cancelar(); }
    else if (!paraOLado && -y > TRAVA_PX) { largar(); navigator.vibrate?.(20); fala.travar(); }
    else seguir(paraOLado ? x : 0, paraOLado ? 0 : y);
  }

  function aoSoltar(e) {
    const t = toque.current;
    largar();
    if (!t) return;
    if (t.envia) {
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) acionar();
    } else if (performance.now() - t.quando < TOQUE_CURTO_MS) fala.travar();
    else fala.concluir("enviar");
  }

  // O Android cancela o toque quando abre um menu ou o pedido de permissão. Não
  // é a pessoa soltando o botão: segue gravando, já travado.
  function aoInterromper() {
    if (toque.current && !toque.current.envia) fala.travar();
    largar();
  }

  return (
    <div ref={raiz} className="relative shrink-0 w-12 h-12">
      <div aria-hidden="true"
        className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-7 w-10 py-3 flex flex-col items-center gap-1.5 rounded-full bg-cinza-850 border border-cinza-700 text-cinza-100 shadow-lg pointer-events-none transition duration-200
          ${segurando ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"}`}>
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
        <svg viewBox="0 0 24 24" className="w-4 h-4 motion-safe:animate-bounce" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 14 6-6 6 6" /></svg>
      </div>

      <button type="button" disabled={ocupado || processando}
        aria-label={processando ? "Aguarde" : envia ? "Enviar" : segurando ? "Gravando" : "Gravar áudio"}
        onPointerDown={aoDescer} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoInterromper}
        // Clique sem ponteiro: teclado ou leitor de tela.
        onClick={e => { if (e.detail === 0) acionar(); }}
        // Senão o navegador gera um clique ao soltar, que fecharia um aviso aberto
        // por cima do botão enquanto o dedo estava nele.
        onTouchEnd={e => { if (e.cancelable) e.preventDefault(); }}
        // Não rouba o foco do campo, senão o teclado do celular fecha ao enviar.
        onMouseDown={e => e.preventDefault()}
        onContextMenu={e => e.preventDefault()}
        style={{ transform: "translate(var(--fala-x, 0px), var(--fala-y, 0px))", WebkitTouchCallout: "none" }}
        className="absolute inset-0 rounded-full text-white select-none touch-none outline-none focus-visible:ring-2 focus-visible:ring-roxo-400 disabled:opacity-60">
        <span className={`absolute inset-0 rounded-full bg-roxo-400 transition duration-200 ease-out ${fase === "parado" || processando ? "opacity-0 scale-100" : fala.falando ? `opacity-30 ${segurando ? "scale-[2.15]" : "scale-[1.35]"}` : `opacity-15 ${segurando ? "scale-[1.8]" : "scale-110"}`}`} />
        <span className={`absolute inset-0 rounded-full bg-roxo-700 transition-transform duration-200 ease-out ${segurando ? "scale-150" : "scale-100"}`} />
        <svg viewBox="0 0 24 24" fill="currentColor" className={camada(!envia && !processando)}>
          <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
          <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
        </svg>
        <svg viewBox="0 0 24 24" fill="currentColor" className={camada(envia && !processando)}><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.1 15 12 3.4 13.9z" /></svg>
        <span className={camada(processando)}><span className="block w-6 h-6 rounded-full border-2 border-white/40 border-t-white animate-spin" /></span>
      </button>
    </div>
  );
}
