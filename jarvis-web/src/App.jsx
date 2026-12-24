import { HashRouter, Routes, Route, useNavigate } from "react-router-dom";
import { useState, useRef, useEffect, lazy, Suspense } from "react";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import { HeaderProvider } from "./contexts/HeaderContext";
import { AuthProvider } from "./contexts/AuthContext";
import { useAuth } from "./contexts/useAuth";
import Login from "./pages/Login";
import logo from "./assets/logo-transparent.webp";
import Chat from "./pages/Chat";
import { acordarServidor } from "./lib/abertura";

// O app abre no Chat; as outras telas vêm logo depois, com ele já na tela.
const TELAS = {
  tarefas: () => import("./pages/Tarefas"),
  gastos: () => import("./pages/Gastos"),
  financeiro: () => import("./pages/Financeiro"),
  estoque: () => import("./pages/Estoque"),
  faculdade: () => import("./pages/Faculdade"),
  configuracoes: () => import("./pages/Configuracoes"),
};
// Internet caiu antes de a tela chegar: avisa, em vez de derrubar o app inteiro.
const tela = buscar => lazy(() => buscar().catch(() => ({ default: TelaNaoAbriu })));
const Tarefas = tela(TELAS.tarefas);
const Gastos = tela(TELAS.gastos);
const Financeiro = tela(TELAS.financeiro);
const Estoque = tela(TELAS.estoque);
const Faculdade = tela(TELAS.faculdade);
const Configuracoes = tela(TELAS.configuracoes);

const EDGE_WIDTH = 24;
const SWIPE_THRESHOLD = 60;
const AUSENCIA_MS = 10 * 60 * 1000;

// Voltou para o app depois de um tempo fora: começa no Chat, pronto para anotar.
// Com uma janela aberta não, para não perder o que estava sendo preenchido.
function VoltaParaOChat() {
  const navegar = useNavigate();

  useEffect(() => {
    let saiu = null;
    const mudou = () => {
      if (document.visibilityState === "hidden") { saiu = Date.now(); return; }
      acordarServidor();
      const fora = saiu ? Date.now() - saiu : 0;
      saiu = null;
      if (fora > AUSENCIA_MS && !document.querySelector("[data-janela]")) navegar("/");
    };
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, [navegar]);

  return null;
}

function TelaNaoAbriu() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center text-sm text-cinza-200">
      Não consegui abrir esta tela. Verifique a internet.
      <button onClick={() => window.location.reload()} className="px-4 py-2.5 rounded-xl border border-cinza-700 text-roxo-400">Tentar de novo</button>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Portao />
    </AuthProvider>
  );
}

// Decide entre splash, login e app. Fica separado de App para poder usar
// useAuth, que só existe dentro do AuthProvider.
function Portao() {
  const { sessao, carregando } = useAuth();

  if (carregando) return <Abertura />;

  if (!sessao) return <Login />;

  return <AppLogado />;
}

// Demorou: quase sempre é falta de internet para renovar o login guardado.
function Abertura() {
  const [demorou, setDemorou] = useState(false);

  useEffect(() => {
    const relogio = setTimeout(() => setDemorou(true), 5000);
    const recarregar = () => window.location.reload();
    window.addEventListener("online", recarregar);
    return () => {
      clearTimeout(relogio);
      window.removeEventListener("online", recarregar);
    };
  }, []);

  return (
    <div className="h-dvh flex flex-col items-center justify-center gap-5 bg-cinza-950 px-6 text-center"
      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <img src={logo} alt="Carregando" className="w-24 h-24 object-contain animate-pulse" />
      {demorou && (
        <>
          <p className="text-sm text-cinza-200 max-w-xs">
            Não consegui conectar. Verifique a internet. Seu login continua guardado.
          </p>
          <button onClick={() => window.location.reload()}
            className="bg-roxo-700 hover:bg-roxo-600 text-white text-sm font-semibold rounded-2xl px-5 py-2.5 transition-colors">
            Tentar de novo
          </button>
        </>
      )}
    </div>
  );
}

function AppLogado() {
  const MENSAGEM_INICIAL = [{ role: "jarvis", text: "Olá, Gabriel! Como posso ajudar hoje? 🤖" }];
  const [chatMessages, setChatMessages] = useState(MENSAGEM_INICIAL);

  useEffect(() => {
    const handler = () => setChatMessages([...MENSAGEM_INICIAL]);
    window.addEventListener("jarvis:reset-chat", handler);
    return () => window.removeEventListener("jarvis:reset-chat", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    acordarServidor();
    const relogio = setTimeout(() => Object.values(TELAS).forEach(t => t().catch(() => {})), 1500);
    return () => clearTimeout(relogio);
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const onMenuClick = () => setSidebarOpen(v => !v);
  const touchStartRef = useRef(null);

  function handleTouchStart(e) {
    if (sidebarOpen) return;
    const x = e.touches[0].clientX;
    if (x > EDGE_WIDTH) return;
    touchStartRef.current = { x, y: e.touches[0].clientY };
  }

  function handleTouchMove(e) {
    if (!touchStartRef.current) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;
    if (dx > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 2) {
      setSidebarOpen(true);
      touchStartRef.current = null;
    }
  }

  function handleTouchEnd() {
    touchStartRef.current = null;
  }

  return (
    <HashRouter>
      <VoltaParaOChat />
      <HeaderProvider>
        <div className="flex h-dvh bg-cinza-950 text-cinza-50 overflow-hidden"
          style={{ fontFamily: "'DM Sans', system-ui, sans-serif", paddingTop: "env(safe-area-inset-top)" }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}>
          <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <Header sidebarOpen={sidebarOpen} onMenuClick={onMenuClick} />
            {/* O fundo preenche a tela, mas o conteúdo não estica em monitor
                largo. Mesma largura no Header, para os dois alinharem. */}
            <main className="flex-1 min-h-0 w-full max-w-6xl mx-auto flex flex-col overflow-hidden">
              <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-cinza-350">Carregando...</div>}>
              <Routes>
                <Route path="/" element={<Chat messages={chatMessages} setMessages={setChatMessages} />} />
                <Route path="/tarefas" element={<Tarefas />} />
                <Route path="/gastos" element={<Gastos />} />
                <Route path="/financeiro" element={<Financeiro />} />
                <Route path="/estoque" element={<Estoque />} />
                <Route path="/faculdade" element={<Faculdade />} />
                <Route path="/configuracoes" element={<Configuracoes />} />
              </Routes>
              </Suspense>
            </main>
          </div>
        </div>
      </HeaderProvider>
    </HashRouter>
  );
}
