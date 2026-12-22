import { useState, useRef, useEffect } from "react";
import logo from "../assets/logo-transparent.png";
import { useHeader } from "../contexts/useHeader";
import Modal from "../components/Modal";
import { api } from "../lib/api";
import { prepararAudio } from "../lib/audio";
import { ditadoDisponivel, iniciarDitado } from "../lib/ditado";

const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID;

function MicIcon({ size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
      <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
    </svg>
  );
}


const ERROS_MICROFONE = {
  NotAllowedError: ["Microfone bloqueado", "O navegador não tem permissão para usar o microfone. Libere nas configurações do site (ícone ao lado do endereço) ou nas permissões do app e tente de novo."],
  NotFoundError: ["Nenhum microfone encontrado", "Conecte um microfone ou escolha um nas configurações de som do aparelho."],
  NotReadableError: ["Microfone ocupado", "Outro programa pode estar usando o microfone. Feche-o e tente de novo."],
};

export default function Chat({ messages, setMessages }) {
  const { setCfg } = useHeader();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [preview, setPreview] = useState(null); // { base64, mimetype, name }
  const chatRef = useRef(null);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const holdTimerRef = useRef(null);
  const isHoldModeRef = useRef(false);
  const recordingRef = useRef(false);
  const pedidoMicRef = useRef(0); // muda quando o pedido de microfone em andamento é cancelado
  const abrindoMicRef = useRef(false);
  const ditadoRef = useRef(null);
  const usarDitadoRef = useRef(ditadoDisponivel);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const [pushStatus, setPushStatus] = useState(
    () => typeof Notification !== "undefined" && Notification.permission === "granted"
  );
  const [modalMsg, setModalMsg] = useState(null);
  const [modalMsgConteudo, setModalMsgConteudo] = useState(null); // mantém o conteúdo visível durante a animação de saída
  if (modalMsg && modalMsg !== modalMsgConteudo) setModalMsgConteudo(modalMsg);
  // Ponteiro grosso = teclado virtual. Lá o Enter tem que quebrar linha (não há
  // Shift+Enter no teclado do celular), então enviar fica só no botão.
  const [ehToque] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches
  );
  const oneSignalRef = useRef(null);

  function showAlert(titulo, corpo) {
    setModalMsg({ titulo, corpo });
  }

  useEffect(() => {
    if (!ONESIGNAL_APP_ID) return;
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: ONESIGNAL_APP_ID,
          serviceWorkerPath: "/OneSignalSDKWorker.js",
          notifyButton: { enable: false },
          welcomeNotification: { disable: true },
        });
        oneSignalRef.current = OneSignal;
        setPushStatus(OneSignal.Notifications.permission);
        OneSignal.Notifications.addEventListener("permissionChange", (granted) => {
          setPushStatus(granted);
        });
      } catch (err) {
        console.error("OneSignal init falhou:", err);
      }
    });
  }, []);

  async function ativarNotificacoes() {
    if (!oneSignalRef.current) {
      showAlert("Aguarde", "Notificações ainda carregando, aguarde um momento e tente novamente.");
      return;
    }
    const isPWA = window.matchMedia("(display-mode: standalone)").matches
      || window.navigator.standalone === true;
    if (!isPWA) {
      showAlert(
        "Adicione à tela de início",
        "Para ativar notificações no iPhone, adicione o JARVIS à tela de início:\n\nSafari → botão Compartilhar → \"Adicionar à Tela de Início\"\n\nDepois abra o app de lá."
      );
      return;
    }
    if (Notification.permission === "denied") {
      showAlert(
        "Notificações bloqueadas",
        "Para ativar: Ajustes → JARVIS → Notificações → Ativar"
      );
      return;
    }
    try {
      await oneSignalRef.current.Notifications.requestPermission();
      setPushStatus(oneSignalRef.current.Notifications.permission);
    } catch (err) {
      console.error("requestPermission falhou:", err);
    }
  }

  useEffect(() => {
    setCfg({
      title: "Chat com JARVIS",
      subtitle: "Texto, imagem, PDF e áudio",
      right: !pushStatus ? (
        <button onClick={ativarNotificacoes}
          className="text-xs px-3 py-1 rounded-full bg-roxo-700/13 border border-roxo-700 text-roxo-400 hover:bg-roxo-700/20 transition-colors">
          🔔 Ativar notificações
        </button>
      ) : (
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs text-emerald-400">Online</span>
        </div>
      ),
      secondRow: null,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushStatus]);

  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages]);

  // No iOS, focar um input com html/body fixos desloca a página inteira pela
  // altura do teclado. A Visual Viewport API reporta a área realmente visível;
  // usamos isso para só mover a barra de input, mantendo header e mensagens fixos.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    function handleResize() {
      const offset = window.innerHeight - vv.height - vv.offsetTop;
      setKeyboardOffset(Math.max(0, Math.round(offset)));
    }
    vv.addEventListener("resize", handleResize);
    vv.addEventListener("scroll", handleResize);
    handleResize();
    return () => {
      vv.removeEventListener("resize", handleResize);
      vv.removeEventListener("scroll", handleResize);
    };
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 150) + "px";
    if (recordingRef.current) el.scrollTop = el.scrollHeight;
  }, [input]);

  async function enviar(textoForcado) {
    // Sem cancelar, a última palavra reconhecida voltaria para o campo já enviado.
    cancelarDitado();
    if (!textoForcado && preview) { enviarArquivo(); return; }
    const texto = (textoForcado ?? input).trim();
    if (!texto || loading) return;
    setInput("");
    setMessages(m => [...m, { role: "user", text: texto }]);
    setLoading(true);
    try {
      const res = await api("/api/mensagem", {
        method: "POST",
        body: JSON.stringify({ texto }),
      });
      const data = await res.json();
      setMessages(m => [...m, { role: "jarvis", text: data.texto || "Não consegui processar.", opcoes: data.opcoes || null }]);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Erro ao conectar. Tente novamente." }]);
    }
    setLoading(false);
  }

  async function enviarArquivo() {
    if (!preview) return;
    const { base64, mimetype, name } = preview;
    setPreview(null);
    setMessages(m => [...m, {
      role: "user",
      text: input.trim() || name,
      attachment: { base64, mimetype },
    }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api("/api/mensagem/arquivo", {
        method: "POST",
        body: JSON.stringify({ base64, mimetype, texto: input.trim() }),
      });
      const data = await res.json();
      setMessages(m => [...m, { role: "jarvis", text: data.texto || "Não consegui processar.", opcoes: data.opcoes || null }]);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Erro ao conectar. Tente novamente." }]);
    }
    setLoading(false);
  }

  async function transcreverGravacao(blob, nomeMicrofone) {
    setTranscrevendo(true);
    try {
      const { base64, mimetype, silencioso } = await prepararAudio(blob);
      if (!base64 || silencioso) {
        showAlert("Não ouvi nada", `O microfone${nomeMicrofone ? ` "${nomeMicrofone}"` : ""} não captou som. Confira se ele não está no mudo e se é o microfone certo nas configurações de som.`);
        return;
      }
      const res = await api("/api/audio/transcrever", {
        method: "POST",
        body: JSON.stringify({ base64, mimetype }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showAlert("Não consegui transcrever", data.erro || data.error || "O servidor não respondeu como esperado. Tente de novo.");
      } else if (!data.texto?.trim()) {
        showAlert("Não entendi o áudio", "Tente falar mais perto do microfone.");
      } else {
        setInput(atual => atual.trim() ? `${atual.trim()} ${data.texto}` : data.texto);
        setTimeout(() => textareaRef.current?.focus(), 50);
      }
    } catch {
      showAlert("Sem conexão", "Não consegui enviar o áudio. Verifique a internet e tente de novo.");
    } finally {
      setTranscrevendo(false);
    }
  }

  function marcarGravando(valor) {
    recordingRef.current = valor;
    setRecording(valor);
  }

  function cancelarDitado() {
    if (!ditadoRef.current) return;
    ditadoRef.current.cancelar();
    ditadoRef.current = null;
    marcarGravando(false);
  }

  // Texto aparece enquanto a pessoa fala. Se o navegador não der conta, cai na
  // gravação comum, que transcreve no servidor ao final.
  function iniciarFala() {
    if (recordingRef.current || abrindoMicRef.current) return;
    if (!usarDitadoRef.current) { iniciarGravacao(); return; }

    const antes = input.trim();
    const mostrar = texto => setInput([antes, texto].filter(Boolean).join(" "));
    marcarGravando(true);
    ditadoRef.current = iniciarDitado({
      onTexto: mostrar,
      onFim: ({ texto, erro }) => {
        const aindaFalando = recordingRef.current;
        ditadoRef.current = null;
        marcarGravando(false);
        if (texto) { mostrar(texto); return; }
        if (erro === "not-allowed") showAlert(...ERROS_MICROFONE.NotAllowedError);
        else if (erro === "audio-capture") showAlert(...ERROS_MICROFONE.NotFoundError);
        else if (erro) {
          usarDitadoRef.current = false;
          if (aindaFalando) iniciarGravacao();
          else showAlert("Tente de novo", "A transcrição ao vivo não funciona neste aparelho. Na próxima, o texto aparece quando você parar de gravar.");
        } else showAlert("Não ouvi nada", "Confira se o microfone não está no mudo e fale um pouco mais perto.");
      },
    });
  }

  async function iniciarGravacao() {
    if (recordingRef.current || abrindoMicRef.current) return;
    const pedido = ++pedidoMicRef.current;
    abrindoMicRef.current = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Soltou o botão ou saiu da tela enquanto o microfone abria: sem isto a
      // gravação começava depois do cancelamento e ficava ligada sozinha.
      if (pedido !== pedidoMicRef.current) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const mr = new MediaRecorder(stream);
      const chunks = [];
      mr.ondataavailable = e => chunks.push(e.data);
      mr.onstop = () => {
        const nomeMicrofone = stream.getAudioTracks()[0]?.label;
        stream.getTracks().forEach(t => t.stop());
        if (streamRef.current !== stream) return; // saiu da tela
        streamRef.current = null;
        transcreverGravacao(new Blob(chunks, { type: mr.mimeType || chunks[0]?.type }), nomeMicrofone);
      };
      mr.start();
      streamRef.current = stream;
      mediaRecorderRef.current = mr;
      marcarGravando(true);
    } catch (err) {
      stream?.getTracks().forEach(t => t.stop());
      if (pedido !== pedidoMicRef.current) return;
      const [titulo, corpo] = ERROS_MICROFONE[err.name] || ["Não consegui gravar", `O microfone não abriu (${err.name || "erro desconhecido"}).`];
      showAlert(titulo, corpo);
    } finally {
      abrindoMicRef.current = false;
    }
  }

  function pararGravacao() {
    if (!recordingRef.current) {
      pedidoMicRef.current++;
      return;
    }
    if (ditadoRef.current) ditadoRef.current.parar();
    else mediaRecorderRef.current?.stop();
    marcarGravando(false);
  }

  useEffect(() => () => {
    pedidoMicRef.current++;
    ditadoRef.current?.cancelar();
    clearTimeout(holdTimerRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  }, []);

  function handleMicClick() {
    if (recordingRef.current) pararGravacao();
    else iniciarFala();
  }

  // Mobile: toque curto = toggle, segurar = gravar enquanto segura
  function handleTouchStart(e) {
    e.preventDefault();
    isHoldModeRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      isHoldModeRef.current = true;
      if (!recordingRef.current) iniciarFala();
    }, 350);
  }

  function handleTouchEnd(e) {
    e.preventDefault();
    clearTimeout(holdTimerRef.current);
    if (isHoldModeRef.current) {
      pararGravacao();
    } else {
      handleMicClick();
    }
  }

  // O Android cancela o toque quando abre um menu ou o pedido de permissão. Não
  // é a pessoa soltando o botão: segue gravando e um novo toque encerra.
  function handleTouchCancel() {
    clearTimeout(holdTimerRef.current);
    isHoldModeRef.current = false;
  }

  function carregarArquivo(file) {
    if (!file) return;
    // iOS às vezes envia file.type vazio para PDFs — infere pelo nome
    const ext = file.name?.split(".").pop()?.toLowerCase();
    const EXT_MAP = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };
    const mimetype = (file.type && file.type !== "application/octet-stream") ? file.type : (EXT_MAP[ext] || file.type);
    const reader = new FileReader();
    reader.onload = ev => setPreview({
      base64: ev.target.result.split(",")[1],
      mimetype,
      // Print screen chega sem nome em alguns navegadores
      name: file.name || `imagem.${mimetype?.split("/")[1] || "png"}`,
    });
    reader.readAsDataURL(file);
  }

  function onFileChange(e) {
    carregarArquivo(e.target.files[0]);
  }

  // Colar imagem (Ctrl+V, print screen, "copiar imagem" de outro site) cai no
  // mesmo preview do botão "+". Ouve na janela, não no textarea, para funcionar
  // mesmo sem o cursor estar no campo.
  useEffect(() => {
    function onPaste(e) {
      for (const item of e.clipboardData?.items || []) {
        if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
        const file = item.getAsFile();
        if (!file) continue;
        // Sem isso, alguns navegadores colam o nome do arquivo como texto
        e.preventDefault();
        carregarArquivo(file);
        return;
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  function formatarWhatsApp(texto) {
    return texto
      .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
      .replace(/_(.*?)_/g, "<em>$1</em>")
      .replace(/~~(.*?)~~/g, "<s>$1</s>")
      .replace(/\n/g, "<br/>");
  }

  const placeholder = recording
    ? "Ouvindo... toque no microfone para parar"
    : transcrevendo
    ? "Transcrevendo..."
    : preview
    ? "Legenda opcional..."
    : "Como posso ajudar hoje?";

  return (
    <div className="flex flex-col h-full">
      {/* Modal de aviso */}
      <Modal open={!!modalMsg} onClose={() => setModalMsg(null)}>
        {modalMsgConteudo && (
          <div className="w-full max-w-sm mx-auto bg-cinza-850 border border-cinza-700 rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 pt-5 pb-4">
              <p className="text-base font-semibold text-white mb-2">{modalMsgConteudo.titulo}</p>
              <p className="text-sm text-cinza-200 leading-relaxed whitespace-pre-line">{modalMsgConteudo.corpo}</p>
            </div>
            <div className="border-t border-cinza-700 px-5 py-3 flex justify-end">
              <button
                onClick={() => setModalMsg(null)}
                className="px-5 py-1.5 bg-roxo-700 hover:bg-roxo-600 rounded-xl text-sm font-semibold text-white transition-colors">
                OK
              </button>
            </div>
          </div>
        )}
      </Modal>
      {/* Mensagens */}
      <div ref={chatRef} className="flex-1 overflow-y-auto px-4 md:px-6 pt-4 pb-52 md:pb-4 flex flex-col gap-4">
        {messages.map((m, i) => {
          const temOpcoes = m.role === "jarvis" && i === messages.length - 1 && !loading && m.opcoes?.botoes?.length > 0;
          return (
          <div key={i} className="flex flex-col gap-2">
            <div className={`flex items-center gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              {m.role === "jarvis" && (
                <img src={logo} alt="JARVIS" className="w-10 h-10 object-contain shrink-0" />
              )}
              <div className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words overflow-hidden
                ${m.role === "user"
                  ? "bg-gradient-to-br from-roxo-700 to-roxo-400 text-white rounded-br-sm"
                  : "bg-cinza-850 text-cinza-200 rounded-bl-sm"}`}>
                {m.attachment?.mimetype?.startsWith("image/") && (
                  <img
                    src={`data:${m.attachment.mimetype};base64,${m.attachment.base64}`}
                    className="rounded-lg max-w-full mb-1"
                    alt="imagem"
                  />
                )}
                {m.attachment && !m.attachment.mimetype?.startsWith("image/") && (
                  <div className="text-xs opacity-70 mb-1">📎 {m.text}</div>
                )}
                {!m.attachment && (
                  <span dangerouslySetInnerHTML={{ __html: formatarWhatsApp(m.text) }} />
                )}
                {m.attachment?.mimetype?.startsWith("image/") && m.text && (
                  <div className="mt-1 text-xs opacity-80">{m.text}</div>
                )}
              </div>
            </div>
            {temOpcoes && (
              <div className="flex flex-wrap items-center gap-2 pl-[52px]">
                {m.opcoes.botoes.map(b => (
                  <button key={b} onClick={() => enviar(b)}
                    className="text-xs px-3 py-1.5 rounded-full bg-roxo-700/13 border border-roxo-700 text-roxo-400 hover:bg-roxo-700/20 transition-colors">
                    {b}
                  </button>
                ))}
                {m.opcoes.dica && (
                  <span className="text-[10px] text-cinza-200 w-full">{m.opcoes.dica}</span>
                )}
              </div>
            )}
          </div>
          );
        })}
        {loading && (
          <div className="flex items-center gap-3">
            <img src={logo} alt="JARVIS" className="w-10 h-10 object-contain shrink-0" />
            <div className="bg-cinza-850 px-4 py-3 rounded-2xl rounded-bl-sm flex gap-1.5 items-center">
              {[0, 1, 2].map(i => (
                <div key={i} className="w-1.5 h-1.5 rounded-full bg-roxo-700 animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Barra inferior: fixa no mobile (acompanha o teclado via Visual Viewport),
          em fluxo normal no desktop */}
      <div className="fixed inset-x-0 bottom-0 md:static md:inset-auto shrink-0 bg-cinza-950"
        style={{ transform: `translateY(-${keyboardOffset}px)` }}>

      {/* Sugestões rápidas */}
      <div className="px-3 pt-2 pb-1 flex gap-2 overflow-x-auto no-scrollbar shrink-0">
        {["Tarefas de hoje", "Tarefas pendentes", "Gastos do mês"].map(s => (
          <button key={s} onClick={() => setInput(s)}
            className="text-xs px-3 py-1 rounded-full border border-cinza-700 text-cinza-200 hover:border-roxo-700 hover:text-roxo-400 transition-all whitespace-nowrap shrink-0">
            {s}
          </button>
        ))}
      </div>

      {/* Input flutuante */}
      <div className="px-3 shrink-0" style={{ paddingBottom: "max(8px, calc(env(safe-area-inset-bottom) * 0.5))" }}>
        <input ref={fileRef} type="file" accept="image/*,application/pdf,.doc,.docx" hidden onChange={onFileChange} />

        {/* Card */}
        <div className="bg-cinza-850 border border-cinza-700 rounded-3xl shadow-lg">

          {/* Preview de arquivo */}
          {preview && (
            <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-cinza-700">
              <span className="text-xs text-roxo-400 flex-1 truncate">📎 {preview.name}</span>
              <button onClick={() => setPreview(null)} className="text-cinza-200 hover:text-white text-xs shrink-0">✕</button>
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              // No celular o Enter quebra linha e só o botão envia; no desktop
              // Enter envia e Shift+Enter quebra linha.
              if (ehToque || e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              enviar();
            }}
            placeholder={placeholder}
            disabled={loading}
            readOnly={recording}
            rows={1}
            style={{ maxHeight: "150px" }}
            className="w-full bg-transparent px-4 pt-3 pb-2 text-[16px] text-cinza-50 placeholder-cinza-350 focus:outline-none resize-none overflow-y-auto leading-relaxed disabled:opacity-50"
          />

          {/* Barra de botões */}
          <div className="flex items-center gap-1 px-2 pb-2 pt-1">
            {/* Botão "+" — abre seletor nativo */}
            <button
              onClick={() => { fileRef.current.value = ""; fileRef.current.click(); }}
              className="w-9 h-9 flex items-center justify-center rounded-full text-cinza-200 hover:bg-cinza-700 hover:text-roxo-400 transition-colors text-2xl font-light leading-none select-none">
              +
            </button>

            <div className="flex-1" />

            {/* Botão microfone */}
            <button
              aria-label={recording ? "Parar gravação" : "Gravar áudio"}
              disabled={transcrevendo}
              onClick={handleMicClick}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchCancel}
              onContextMenu={e => e.preventDefault()}
              className={`relative w-10 h-10 flex items-center justify-center rounded-full transition-all select-none touch-none
                ${recording ? "" : "text-cinza-200 hover:bg-cinza-700 hover:text-roxo-400"}`}>
              {recording ? (
                <>
                  <div className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-40" />
                  <div className="absolute inset-0 rounded-full bg-red-500" />
                  <span className="relative z-10 text-white"><MicIcon size={18} /></span>
                </>
              ) : transcrevendo ? (
                <span className="text-roxo-400 animate-pulse"><MicIcon size={20} /></span>
              ) : (
                <MicIcon size={20} />
              )}
            </button>

            {/* Botão Enviar */}
            {/* onClick={enviar} passaria o evento de clique como `textoForcado` */}
            <button
              onClick={() => enviar()}
              disabled={loading || transcrevendo || (!input.trim() && !preview)}
              className="px-4 py-2 bg-roxo-700 hover:bg-roxo-600 disabled:opacity-50 rounded-2xl text-sm font-semibold text-white transition-colors ml-1">
              Enviar
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
