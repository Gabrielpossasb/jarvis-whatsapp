// ─────────────────────────────────────────────
//  src/lib/abertura.js — o que faz o app abrir rápido
// ─────────────────────────────────────────────

import { JARVIS_URL } from "./api";

/** Liga o service worker que guarda o site no aparelho (public/OneSignalSDKWorker.js). */
export function guardarNoAparelho() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  // Saiu versão nova logo na abertura: troca já, se a pessoa ainda não tocou em
  // nada. Depois disso só entra na próxima vez, para não apagar o que ela faz.
  let mexeu = false;
  const marcar = () => { mexeu = true; };
  window.addEventListener("pointerdown", marcar, { once: true, capture: true });
  window.addEventListener("keydown", marcar, { once: true, capture: true });
  navigator.serviceWorker.addEventListener("message", e => {
    if (e.data === "jarvis:versao-nova" && !mexeu && performance.now() < 8000) window.location.reload();
  });

  // Quem já ativou as notificações tem o mesmo arquivo registrado pelo
  // OneSignal, com parâmetros próprios. Registrar por cima brigaria com ele.
  window.addEventListener("load", async () => {
    try {
      if (!await navigator.serviceWorker.getRegistration("/")) await navigator.serviceWorker.register("/OneSignalSDKWorker.js");
    } catch { /* sem isso o app só abre mais devagar */ }
  });
}

/** A hospedagem gratuita dorme: chama o servidor ao abrir, e não só ao enviar. */
export function acordarServidor() {
  if (JARVIS_URL) fetch(`${JARVIS_URL}/`).catch(() => {});
}
