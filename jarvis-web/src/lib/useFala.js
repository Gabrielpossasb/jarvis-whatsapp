import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { prepararAudio } from "./audio";
import { registrar } from "./registro";
import { ditadoDisponivel, ehIOS, iniciarDitado } from "./ditado";

const ERROS_MICROFONE = {
  NotAllowedError: ["Microfone bloqueado", "O navegador não tem permissão para usar o microfone. Libere nas configurações do site (ícone ao lado do endereço) ou nas permissões do app e tente de novo."],
  NotFoundError: ["Nenhum microfone encontrado", "Conecte um microfone ou escolha um nas configurações de som do aparelho."],
  NotReadableError: ["Microfone ocupado", "Outro programa pode estar usando o microfone. Feche-o e tente de novo."],
};
const VOLUME_DE_FALA = 0.02;
const ESPERA_ARRUMAR_MS = 6000;

// Aparelho em que a transcrição ao vivo não funciona: vai direto para a gravação,
// senão o começo de toda fala se perderia na tentativa. Depois de uns dias tenta
// de novo, porque pode ter sido só a internet.
const CHAVE_SEM_DITADO = "jarvis-sem-ditado", DIAS_SEM_DITADO = 7;
let semDitado = !ditadoDisponivel;
try {
  if (Date.now() - Number(localStorage.getItem(CHAVE_SEM_DITADO)) < DIAS_SEM_DITADO * 864e5) semDitado = true;
} catch { /* sem armazenamento, tenta ao vivo */ }
function desistirDoDitado(lembrar) {
  semDitado = true;
  try { if (lembrar) localStorage.setItem(CHAVE_SEM_DITADO, String(Date.now())); } catch { /* vale só até fechar */ }
}

// A IA do servidor tira hesitações e corrige palavras (handlers/fala.js). Sem
// resposta a tempo, segue o que foi ouvido: melhor cru do que perdido.
async function arrumar(original) {
  const cru = { texto: original, original, duvida: null };
  const corte = new AbortController();
  const relogio = setTimeout(() => corte.abort(), ESPERA_ARRUMAR_MS);
  try {
    const res = await api("/api/fala/arrumar", { method: "POST", body: JSON.stringify({ texto: original }), signal: corte.signal });
    const data = await res.json();
    return res.ok && data.texto ? { texto: data.texto, original, duvida: data.duvida || null } : cru;
  } catch {
    return cru;
  } finally {
    clearTimeout(relogio);
  }
}

// Avisa quando há voz no microfone, para a animação responder a quem fala.
function vigiarVolume(stream, onFala) {
  // No iPhone, ouvir o microfone por dois caminhos ao mesmo tempo pode deixar a
  // gravação muda. Lá a animação fica fixa, e a gravação com o microfone só para ela.
  if (ehIOS) { onFala(true); return () => {}; }
  let ctx;
  try {
    ctx = new AudioContext();
    ctx.resume().catch(() => {});
    const medidor = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(medidor);
    const amostras = new Float32Array(medidor.fftSize);
    const relogio = setInterval(() => {
      medidor.getFloatTimeDomainData(amostras);
      onFala(Math.sqrt(amostras.reduce((s, v) => s + v * v, 0) / amostras.length) > VOLUME_DE_FALA);
    }, 120);
    return () => { clearInterval(relogio); ctx.close().catch(() => {}); };
  } catch {
    ctx?.close().catch(() => {});
    return () => {};
  }
}

/**
 * Gravação de voz do chat. Usa a transcrição ao vivo do navegador e, onde ela
 * não funciona, grava o áudio e transcreve no servidor.
 *
 * Fases: "parado" → "segurando" (dedo no botão) → "travado" (mãos livres) →
 * "processando" (esperando o texto final) → "arrumando" (IA) → "parado".
 *
 * @param {boolean} [arrumarTexto] - passar pela IA que limpa a fala antes de entregar
 * @param {(f: {texto: string, original: string}) => void} onEnviar - a pessoa mandou enviar
 * @param {(f: {texto: string, original: string, duvida: string|null}) => void} onRevisar - pediu
 *   para editar, a gravação acabou sozinha ou ficou dúvida num valor
 * @param {(titulo: string, corpo: string) => void} onAviso
 */
export function useFala({ arrumarTexto = true, onEnviar, onRevisar, onAviso }) {
  const [fase, setFase] = useState("parado");
  const [texto, setTexto] = useState("");
  const [ouvindo, setOuvindo] = useState(false); // o microfone já abriu
  const [falando, setFalando] = useState(false);
  const [aoVivo, setAoVivo] = useState(true); // falso: o texto só vem ao parar
  const faseRef = useRef("parado");
  const destinoRef = useRef(null); // "enviar" | "revisar", quando a pessoa encerra
  const fonteRef = useRef(null); // { parar, cancelar } de quem está captando
  const vezRef = useRef(0); // muda ao sair da tela: resposta atrasada é ignorada
  const avisos = useRef({});
  useEffect(() => { avisos.current = { onEnviar, onRevisar, onAviso }; });

  const mudar = useCallback(nova => { faseRef.current = nova; setFase(nova); }, []);

  const encerrar = useCallback(() => {
    fonteRef.current = null;
    mudar("parado");
    setOuvindo(false);
    setFalando(false);
  }, [mudar]);

  const entregar = useCallback(async final => {
    const destino = destinoRef.current, vez = ++vezRef.current;
    fonteRef.current = null;
    let resultado = { texto: final, original: final, duvida: null };
    if (arrumarTexto) {
      setTexto(final);
      setFalando(false);
      mudar("arrumando");
      resultado = await arrumar(final);
      if (vez !== vezRef.current) return;
    }
    encerrar();
    if (destino === "enviar" && !resultado.duvida) avisos.current.onEnviar(resultado);
    else avisos.current.onRevisar(resultado);
  }, [arrumarTexto, encerrar, mudar]);

  const falhar = useCallback((titulo, corpo) => {
    registrar("voz falhou", { corpo }, titulo);
    encerrar();
    avisos.current.onAviso(titulo, corpo);
  }, [encerrar]);

  const transcrever = useCallback(async (blob, microfone, valeu) => {
    mudar("processando");
    try {
      const { base64, mimetype, silencioso } = await prepararAudio(blob);
      registrar("gravou áudio", { gravado: blob.type, bytes: blob.size, enviado: mimetype, silencioso, microfone });
      if (!valeu()) return;
      if (!base64 || silencioso) {
        falhar("Não ouvi nada", `O microfone${microfone ? ` "${microfone}"` : ""} não captou som. Confira se ele não está no mudo e se é o microfone certo nas configurações de som.`);
        return;
      }
      const res = await api("/api/audio/transcrever", { method: "POST", body: JSON.stringify({ base64, mimetype }) });
      const data = await res.json().catch(() => ({}));
      if (!valeu()) return;
      if (!res.ok) falhar("Não consegui transcrever", data.erro || data.error || "O servidor não respondeu como esperado. Tente de novo.");
      else if (!data.texto?.trim()) falhar("Não entendi o áudio", "Tente falar mais perto do microfone.");
      else entregar(data.texto.trim());
    } catch {
      if (valeu()) falhar("Sem conexão", "Não consegui enviar o áudio. Verifique a internet e tente de novo.");
    }
  }, [entregar, falhar, mudar]);

  const gravar = useCallback(async () => {
    setAoVivo(false);
    let cancelada = false, gravador = null, stream = null, pararVolume = () => {};
    const soltar = () => { pararVolume(); stream?.getTracks().forEach(t => t.stop()); };
    const fonte = {
      parar() {
        if (gravador) { gravador.stop(); return; }
        // Encerrou antes de o microfone abrir: não há o que transcrever.
        fonte.cancelar();
        encerrar();
      },
      cancelar() {
        cancelada = true;
        if (gravador?.state === "recording") gravador.stop();
        soltar();
      },
    };
    fonteRef.current = fonte;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelada) { soltar(); return; }
      gravador = new MediaRecorder(stream);
      const partes = [];
      gravador.ondataavailable = e => partes.push(e.data);
      gravador.onstop = () => {
        const microfone = stream.getAudioTracks()[0]?.label;
        soltar();
        if (!cancelada) transcrever(new Blob(partes, { type: gravador.mimeType || partes[0]?.type }), microfone, () => !cancelada);
      };
      gravador.start();
      setOuvindo(true);
      pararVolume = vigiarVolume(stream, setFalando);
    } catch (err) {
      soltar();
      if (!cancelada) falhar(...(ERROS_MICROFONE[err.name] || ["Não consegui gravar", `O microfone não abriu (${err.name || "erro desconhecido"}).`]));
    }
  }, [encerrar, falhar, transcrever]);

  const ditar = useCallback(() => {
    setAoVivo(true);
    fonteRef.current = iniciarDitado({
      onTexto: setTexto,
      onInicio: () => setOuvindo(true),
      onFala: setFalando,
      onFim: ({ texto: final, erro }) => {
        registrar("transcrição ao vivo", { texto: final, encerrada: destinoRef.current || "sozinha" }, erro);
        if (final) { entregar(final); return; }
        // Microfone bloqueado ou ausente não é defeito do ditado: a gravação abaixo
        // esbarra no mesmo problema e explica.
        const doMicrofone = erro === "not-allowed" || erro === "audio-capture";
        if (!doMicrofone) desistirDoDitado(erro && erro !== "sem-texto");
        // Ainda falando: continua, gravando. Depois desta chamada, porque o ditado
        // pode falhar antes mesmo de devolver a fonte.
        if (!destinoRef.current) { setOuvindo(false); setTimeout(() => { if (faseRef.current !== "parado") gravar(); }, 0); }
        else if (erro === "not-allowed") falhar(...ERROS_MICROFONE.NotAllowedError);
        else if (erro === "audio-capture") falhar(...ERROS_MICROFONE.NotFoundError);
        else falhar("Não peguei o que você disse", "Tente de novo. Agora vou gravar o áudio e o texto aparece quando você parar.");
      },
    });
  }, [entregar, falhar, gravar]);

  const comecar = useCallback(() => {
    if (faseRef.current !== "parado") return;
    destinoRef.current = null;
    setTexto("");
    mudar("segurando");
    navigator.vibrate?.(12);
    if (semDitado) gravar(); else ditar();
  }, [ditar, gravar, mudar]);

  const travar = useCallback(() => {
    if (faseRef.current === "segurando") mudar("travado");
  }, [mudar]);

  const concluir = useCallback(destino => {
    if (faseRef.current !== "segurando" && faseRef.current !== "travado") return;
    destinoRef.current = destino;
    mudar("processando");
    setFalando(false);
    fonteRef.current?.parar();
  }, [mudar]);

  const cancelar = useCallback(() => {
    if (faseRef.current === "parado") return;
    vezRef.current++;
    fonteRef.current?.cancelar();
    encerrar();
  }, [encerrar]);

  useEffect(() => () => {
    vezRef.current++;
    fonteRef.current?.cancelar();
    fonteRef.current = null;
    faseRef.current = "parado";
  }, []);

  return { fase, texto, ouvindo, falando, aoVivo, comecar, travar, concluir, cancelar };
}
