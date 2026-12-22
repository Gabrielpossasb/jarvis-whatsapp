// ─────────────────────────────────────────────
//  src/lib/audio.js — prepara a gravação para transcrição
// ─────────────────────────────────────────────

const TAXA = 16000;
// Acima disso o WAV fica grande demais para o limite de upload da transcrição.
const MAX_SEGUNDOS_WAV = 300;
// Só silêncio digital (microfone mudo ou desligado). Baixo de propósito: recusar
// uma gravação boa de microfone fraco é pior que transcrever ruído.
const PICO_MINIMO = 0.001;
// Gravação sem nenhum som dentro tem só o cabeçalho do arquivo.
const BYTES_VAZIO = 500;

function paraBase64(blob) {
  return new Promise((ok, erro) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(",")[1] || "");
    reader.onerror = () => erro(reader.error);
    reader.readAsDataURL(blob);
  });
}

function montarWav(amostras) {
  const v = new DataView(new ArrayBuffer(44 + amostras.length * 2));
  const texto = (pos, s) => [...s].forEach((c, i) => v.setUint8(pos + i, c.charCodeAt(0)));
  texto(0, "RIFF"); v.setUint32(4, 36 + amostras.length * 2, true); texto(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, TAXA, true); v.setUint32(28, TAXA * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  texto(36, "data"); v.setUint32(40, amostras.length * 2, true);
  amostras.forEach((a, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a)) * 0x7fff, true));
  return new Blob([v], { type: "audio/wav" });
}

// Cada navegador grava num formato (Chrome em webm, iPhone em mp4) e a
// transcrição recusa alguns. WAV serve para todos, e ter as amostras na mão
// permite saber se o microfone captou alguma coisa.
export async function prepararAudio(blob) {
  let buffer;
  try {
    buffer = await new OfflineAudioContext(1, 1, TAXA).decodeAudioData(await blob.arrayBuffer());
  } catch {
    return { base64: await paraBase64(blob), mimetype: blob.type, silencioso: blob.size < BYTES_VAZIO };
  }

  const canais = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  const mono = canais[0].map((_, i) => canais.reduce((s, c) => s + c[i], 0) / canais.length);
  const silencioso = !mono.some(a => Math.abs(a) > PICO_MINIMO);
  const envio = buffer.duration > MAX_SEGUNDOS_WAV ? blob : montarWav(mono);
  return { base64: await paraBase64(envio), mimetype: envio.type, silencioso };
}
