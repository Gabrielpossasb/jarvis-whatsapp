// Guarda o site no aparelho para ele abrir sem esperar a internet. Fica neste
// arquivo porque só pode haver um service worker por site, e o das notificações
// já ocupa a vaga. Dados (Supabase e servidor) nunca são guardados aqui.
const PREFIXO = "jarvis-site-";

const versoesGuardadas = async () => (await caches.keys()).filter(n => n.startsWith(PREFIXO));

// A página "/" é gravada por último: sem ela, a versão está incompleta.
async function paginaGuardada() {
  for (const nome of (await versoesGuardadas()).reverse()) {
    const pagina = await (await caches.open(nome)).match("/");
    if (pagina) return pagina;
  }
}

async function buscar(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

let atualizando = null;
function atualizar() {
  atualizando ??= baixarVersaoNova().catch(() => {}).finally(() => { atualizando = null; });
  return atualizando;
}

async function baixarVersaoNova() {
  const { versao, arquivos } = await (await buscar("/arquivos.json")).json();
  const nome = PREFIXO + versao;
  const antes = await versoesGuardadas();
  if (antes.at(-1) === nome && await (await caches.open(nome)).match("/")) return;
  await caches.delete(nome); // incompleta, ou uma versão antiga que voltou ao ar

  const cache = await caches.open(nome);
  await Promise.all(arquivos.map(async a => cache.put(a, (await caches.match(a)) || await buscar(a))));
  const pagina = await buscar("/");
  const usados = (await pagina.clone().text()).match(/\/assets\/[^"']+/g) || [];
  // Publicação no meio do caminho: a página já é de outra versão. Fica para a próxima.
  if (!usados.every(u => arquivos.includes(u))) { await caches.delete(nome); return; }
  await cache.put("/", pagina);

  // A anterior continua: uma tela aberta ainda pode pedir os arquivos dela.
  const todas = await versoesGuardadas();
  await Promise.all(todas.slice(0, -2).map(n => caches.delete(n)));
  if (antes.length) for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage("jarvis:versao-nova");
}

self.addEventListener("activate", e => e.waitUntil(atualizar()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (e.request.mode === "navigate" && url.pathname === "/") {
    e.respondWith(paginaGuardada().catch(() => null).then(p => p || fetch(e.request)));
    e.waitUntil(atualizar());
  } else if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.match(url.pathname).catch(() => null).then(a => a || fetch(e.request)));
  }
});

importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
