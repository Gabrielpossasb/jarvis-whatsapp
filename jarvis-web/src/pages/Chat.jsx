import { useState, useRef, useEffect } from "react";
import logo from "../assets/logo-transparent.webp";
import { useHeader } from "../contexts/useHeader";
import Modal from "../components/Modal";
import { api } from "../lib/api";
import { useFala } from "../lib/useFala";
import BotaoFala from "../components/BotaoFala";
import PainelFala from "../components/PainelFala";

const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID;

// O que o microfone ouviu, para conferir quando o texto arrumado parecer estranho.
function TextoOuvido({ original }) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setAberto(a => !a)} aria-expanded={aberto}
        className="py-2 -my-1 text-xs text-white/75 underline decoration-white/30 underline-offset-2">
        {aberto ? "Esconder" : "Ver o que ouvi"}
      </button>
      {aberto && <div className="mt-1 text-xs text-white/75 italic">“{original}”</div>}
    </div>
  );
}

export default function Chat({ messages, setMessages }) {
  const { setCfg } = useHeader();
  const [input, setInput] = useState("");
  const [falado, setFalado] = useState(null); // { original, duvida } do texto falado que está no campo
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState(null); // { base64, mimetype, name }
  const chatRef = useRef(null);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);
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
  }, [input]);

  async function enviar(textoForcado, ouvido = textoForcado ? null : falado?.original) {
    if (!textoForcado && preview) { enviarArquivo(); return; }
    const texto = (textoForcado ?? input).trim();
    if (!texto || loading) return;
    setInput("");
    setFalado(null);
    setMessages(m => [...m, { role: "user", text: texto, original: ouvido && ouvido !== texto ? ouvido : null }]);
    setLoading(true);
    try {
      const res = await api("/api/mensagem", {
        method: "POST",
        body: JSON.stringify({ texto }),
      });
      const data = await res.json();
      setMessages(m => [...m, { role: "jarvis", text: data.texto || data.erro || "O servidor não respondeu como esperado. Tente de novo.", opcoes: data.opcoes || null }]);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Erro ao conectar. Tente novamente." }]);
    }
    setLoading(false);
  }

  async function enviarArquivo() {
    if (!preview) return;
    const { base64, mimetype, name } = preview;
    setPreview(null);
    setFalado(null);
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
      setMessages(m => [...m, { role: "jarvis", text: data.texto || data.erro || "O servidor não respondeu como esperado. Tente de novo.", opcoes: data.opcoes || null }]);
    } catch {
      setMessages(m => [...m, { role: "jarvis", text: "Erro ao conectar. Tente novamente." }]);
    }
    setLoading(false);
  }

  const fala = useFala({
    onEnviar: ({ texto, original }) => enviar(texto, original),
    onRevisar: ({ texto, original, duvida }) => {
      setInput(texto);
      setFalado({ original, duvida });
      setTimeout(() => textareaRef.current?.focus(), 50);
    },
    onAviso: showAlert,
  });
  const gravando = fala.fase !== "parado";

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

  const placeholder = preview ? "Legenda opcional..." : "Digite ou fale...";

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
      <div ref={chatRef} className="flex-1 overflow-y-auto px-4 md:px-6 pt-4 pb-40 md:pb-4 flex flex-col gap-4">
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
                {m.original && <TextoOuvido original={m.original} />}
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
          <button key={s} onClick={() => { setInput(s); setFalado(null); }}
            className="text-xs px-3 py-1 rounded-full border border-cinza-700 text-cinza-200 hover:border-roxo-700 hover:text-roxo-400 transition-all whitespace-nowrap shrink-0">
            {s}
          </button>
        ))}
      </div>

      {/* Input flutuante */}
      <div className="px-3 shrink-0" style={{ paddingBottom: "max(8px, calc(env(safe-area-inset-bottom) * 0.5))" }}>
        <input ref={fileRef} type="file" accept="image/*,application/pdf,.doc,.docx" hidden onChange={onFileChange} />

        <div data-barra-fala className="flex items-end gap-2">
          {/* Campo de texto e painel de gravação ocupam o mesmo lugar, para um
              se transformar no outro sem a barra pular de tamanho. */}
          <div className="flex-1 min-w-0 grid bg-cinza-850 border border-cinza-700 rounded-3xl shadow-lg">
            <div inert={gravando}
              className={`col-start-1 row-start-1 min-w-0 self-end transition duration-200 ${gravando ? "opacity-0 -translate-x-3" : "opacity-100 translate-x-0"}`}>
              {preview && (
                <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-cinza-700">
                  <span className="text-xs text-roxo-400 flex-1 truncate">📎 {preview.name}</span>
                  <button onClick={() => setPreview(null)} aria-label="Tirar arquivo" className="p-3 -m-3 text-cinza-200 hover:text-white text-xs shrink-0">✕</button>
                </div>
              )}
              {falado && (falado.duvida || falado.original !== input.trim()) && (
                <div role="alert" className="px-4 pt-3 text-xs">
                  {falado.duvida && <div className="font-medium text-amber-400">{falado.duvida}</div>}
                  <div className="text-cinza-200 mt-0.5 line-clamp-3">Ouvi: “{falado.original}”</div>
                </div>
              )}
              <div className="flex items-end">
                <button
                  onClick={() => { fileRef.current.value = ""; fileRef.current.click(); }}
                  aria-label="Anexar foto ou arquivo"
                  className="w-11 h-12 shrink-0 flex items-center justify-center rounded-full text-cinza-200 hover:text-roxo-400 transition-colors text-2xl font-light leading-none select-none">
                  +
                </button>
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={e => {
                    setInput(e.target.value);
                    if (!e.target.value.trim()) setFalado(null);
                  }}
                  onKeyDown={e => {
                    // No celular o Enter quebra linha e só o botão envia; no desktop
                    // Enter envia e Shift+Enter quebra linha.
                    if (ehToque || e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    enviar();
                  }}
                  placeholder={placeholder}
                  disabled={loading}
                  rows={1}
                  style={{ maxHeight: "150px" }}
                  className="flex-1 min-w-0 bg-transparent pr-4 py-[11px] text-[16px] text-cinza-50 placeholder-cinza-350 focus:outline-none resize-none overflow-y-auto leading-relaxed disabled:opacity-50"
                />
              </div>
            </div>
            <div inert={!gravando}
              className={`col-start-1 row-start-1 min-w-0 self-end transition duration-200 ${gravando ? "opacity-100 translate-x-0" : "opacity-0 translate-x-3"}`}>
              {gravando && <PainelFala fala={fala} />}
            </div>
          </div>

          <BotaoFala fala={fala} temTexto={!!input.trim() || !!preview} onEnviar={() => enviar()} ocupado={loading} />
        </div>
        <span role="status" className="sr-only">{fala.fase === "arrumando" ? "Arrumando o texto" : fala.fase === "processando" ? "Transcrevendo" : gravando ? "Gravando" : ""}</span>
      </div>
      </div>
    </div>
  );
}
