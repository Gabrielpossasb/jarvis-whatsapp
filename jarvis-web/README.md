# JARVIS — app web (PWA)

Interface do [JARVIS](../README.md): chat com texto, áudio e foto, dashboard financeiro, tarefas, estoque e calendário acadêmico. React 19 + Vite + Tailwind, instalável no celular como PWA.

- Autenticação por sessão do Supabase (JWT); o acesso aos dados é protegido por RLS no banco.
- Lê tabelas direto do Supabase e usa a API do backend só para lógica de negócio (chat, cron, configuração).
- Testes de layout no navegador com Playwright (`e2e/`).

```bash
cp .env.example .env     # URL do Supabase, chave anon e URL da API
npm install
npm run dev              # desenvolvimento
npm run build            # build de produção
npm run lint
npm run test:e2e         # Playwright
```
