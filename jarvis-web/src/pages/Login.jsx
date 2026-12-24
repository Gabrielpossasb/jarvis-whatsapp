import { useState } from "react";
import { useAuth } from "../contexts/useAuth";
import logo from "../assets/logo-transparent.webp";

export default function Login() {
  const { entrar } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const { error } = await entrar(email, senha);
    // Em caso de sucesso não mexemos em `enviando`: o onAuthStateChange troca a
    // tela inteira, e desligar o spinner antes disso faz o botão piscar.
    if (error) {
      setErro(error.message === "Invalid login credentials"
        ? "E-mail ou senha incorretos."
        : "Não foi possível entrar. Tente de novo.");
      setEnviando(false);
    }
  }

  return (
    // Rola por dentro: html/body são fixos e sem scroll, então em tela baixa
    // (celular deitado) o botão Entrar ficaria inalcançável.
    <div className="h-dvh overflow-y-auto bg-cinza-950"
      style={{ fontFamily: "'DM Sans', system-ui, sans-serif", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="min-h-full flex items-center justify-center px-4 py-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <img src={logo} alt="" className="w-28 h-28 object-contain mx-auto mb-1" />
          <h1 className="text-roxo-400 text-xl font-mono font-medium tracking-widest">JARVIS</h1>
          <p className="text-cinza-350 text-[10px] tracking-wider mt-1">ASSISTENTE PESSOAL</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-cinza-850 border border-cinza-700 rounded-3xl shadow-lg p-5 space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-cinza-200 mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-cinza-950 border border-cinza-700 rounded-2xl px-4 py-2.5 text-cinza-50 text-sm
                         placeholder:text-cinza-350 focus:outline-none focus:border-roxo-700 transition-colors"
              placeholder="voce@email.com"
            />
          </div>

          <div>
            <label htmlFor="senha" className="block text-xs font-medium text-cinza-200 mb-1.5">
              Senha
            </label>
            <input
              id="senha"
              type="password"
              required
              autoComplete="current-password"
              value={senha}
              onChange={e => setSenha(e.target.value)}
              className="w-full bg-cinza-950 border border-cinza-700 rounded-2xl px-4 py-2.5 text-cinza-50 text-sm
                         placeholder:text-cinza-350 focus:outline-none focus:border-roxo-700 transition-colors"
              placeholder="••••••••"
            />
          </div>

          {erro && (
            <p className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-2xl px-4 py-2">
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="w-full bg-roxo-700 hover:bg-roxo-600 disabled:opacity-50 disabled:cursor-not-allowed
                       text-white font-semibold rounded-2xl py-2.5 text-sm transition-colors"
          >
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="text-center text-xs text-cinza-350 mt-6">
          Acesso restrito. A conta é criada pelo painel do Supabase.
        </p>
      </div>
      </div>
    </div>
  );
}
