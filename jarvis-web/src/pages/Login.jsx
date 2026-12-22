import { useState } from "react";
import { useAuth } from "../contexts/useAuth";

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
    <div className="min-h-dvh flex items-center justify-center bg-cinza-950 px-4"
      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">🤖</div>
          <h1 className="text-2xl font-semibold text-cinza-50">JARVIS</h1>
          <p className="text-sm text-cinza-350 mt-1">Entre para acessar seus dados</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-cinza-900 border border-cinza-700 rounded-2xl p-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-cinza-300 mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-cinza-850 border border-cinza-700 rounded-xl px-3 py-2.5 text-cinza-50 text-sm
                         placeholder:text-cinza-350 focus:outline-none focus:border-roxo-700 transition-colors"
              placeholder="voce@email.com"
            />
          </div>

          <div>
            <label htmlFor="senha" className="block text-xs font-medium text-cinza-300 mb-1.5">
              Senha
            </label>
            <input
              id="senha"
              type="password"
              required
              autoComplete="current-password"
              value={senha}
              onChange={e => setSenha(e.target.value)}
              className="w-full bg-cinza-850 border border-cinza-700 rounded-xl px-3 py-2.5 text-cinza-50 text-sm
                         placeholder:text-cinza-350 focus:outline-none focus:border-roxo-700 transition-colors"
              placeholder="••••••••"
            />
          </div>

          {erro && (
            <p className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-xl px-3 py-2">
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="w-full bg-roxo-700 hover:bg-roxo-900 disabled:opacity-50 disabled:cursor-not-allowed
                       text-white font-medium rounded-xl py-2.5 text-sm transition-colors"
          >
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="text-center text-xs text-cinza-350 mt-6">
          Acesso restrito. A conta é criada pelo painel do Supabase.
        </p>
      </div>
    </div>
  );
}
