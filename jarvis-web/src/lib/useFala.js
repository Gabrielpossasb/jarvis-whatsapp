import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { prepararAudio } from "./audio";
import { ditadoDisponivel, iniciarDitado } from "./ditado";

const ERROS_MICROFONE = {
  NotAllowedError: ["Microfone bloqueado", "O navegador não tem permissão para usar o microfone. Libere nas configurações do site (ícone ao lado do endereço) ou nas permissões do app e tente de novo."],
  NotFoundError: ["Nenhum microfone encontrado", "Conecte um microfone ou escolha um nas configurações de som do aparelho."],
  NotReadableError: ["Microfone ocupado", "Outro programa pode estar usando o microfone. Feche-o e tente de novo."],
};
const VOLUME_DE_FALA = 0.02;
const ESPERA_ARRUMAR_MS = 6000;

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
  let ctx;
  try {
    ctx = new AudioContext();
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
  const faseRef = useRef("parado");
  const destinoRef = useRef(null); // "enviar" | "revisar", quando a pessoa encerra
  const fonteRef = useRef(null); // { parar, cancelar } de quem está captando
  const vezRef = useRef(0); // muda ao sair da tela: resposta atrasada é ignorada
  const semDitadoRef = useRef(!ditadoDisponivel);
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
    encerrar();
    avisos.current.onAviso(titulo, corpo);
  }, [encerrar]);

  const transcrever = useCallback(async (blob, microfone, valeu) => {
    mudar("processando");
    try {
      const { base64, mimetype, silencioso } = await prepararAudio(blob);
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
    fonteRef.current = iniciarDitado({
      onTexto: setTexto,
      onInicio: () => setOuvindo(true),
      onFala: setFalando,
      onFim: ({ texto: final, erro }) => {
        if (final) { entregar(final); return; }
        if (erro === "not-allowed") falhar(...ERROS_MICROFONE.NotAllowedError);
        else if (erro === "audio-capture") falhar(...ERROS_MICROFONE.NotFoundError);
        else if (erro) {
          semDitadoRef.current = true;
          // Depois desta chamada: o ditado pode falhar antes mesmo de devolver a fonte.
          if (!destinoRef.current) { setOuvindo(false); setTimeout(() => { if (faseRef.current !== "parado") gravar(); }, 0); }
          else falhar("Tente de novo", "A transcrição ao vivo não funciona neste aparelho. Na próxima, o texto aparece quando você terminar de gravar.");
        } else falhar("Não ouvi nada", "Confira se o microfone não está no mudo e fale um pouco mais perto.");
      },
    });
  }, [entregar, falhar, gravar]);

  const comecar = useCallback(() => {
    if (faseRef.current !== "parado") return;
    destinoRef.current = null;
    setTexto("");
    mudar("segurando");
    navigator.vibrate?.(12);
    if (semDitadoRef.current) gravar(); else ditar();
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

  return { fase, texto, ouvindo, falando, comecar, travar, concluir, cancelar };
}
