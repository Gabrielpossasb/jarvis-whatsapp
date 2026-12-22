// Lança erro em qualquer falha: quem chama é cron job, e o erro precisa chegar
// em cron_logs. Engolir aqui fazia o log dizer "sucesso" sem nada ter sido enviado.
async function enviarPush(titulo, corpo) {
  const appId = process.env.ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_REST_API_KEY;
  if (!appId || !apiKey) throw new Error("OneSignal não configurado (ONESIGNAL_APP_ID / ONESIGNAL_REST_API_KEY)");

  const res = await fetch("https://onesignal.com/api/v1/notifications", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Basic ${apiKey}`,
    },
    body: JSON.stringify({
      app_id: appId,
      included_segments: ["All"],
      headings: { en: titulo },
      contents: { en: corpo },
      ...(process.env.JARVIS_WEB_URL && {
        chrome_web_icon: `${process.env.JARVIS_WEB_URL}/icons/icon-192.png`,
      }),
    }),
  });
  const data = await res.json().catch(() => ({}));
  // Sem nenhum aparelho inscrito o OneSignal responde 200, mas sem id.
  if (!res.ok || !data.id) {
    throw new Error(`OneSignal push falhou (${res.status}): ${JSON.stringify(data.errors || data)}`);
  }
}

module.exports = { enviarPush };
