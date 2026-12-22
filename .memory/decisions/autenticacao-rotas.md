# Autenticação nas rotas web da API

**Status:** o token estático foi substituído por sessão do Supabase em 01/10/2026. O histórico abaixo fica registrado porque explica por que o token estático não era suficiente — é um erro fácil de repetir.

## Hoje: sessão do Supabase (JWT)

**Decisão:** `autenticarWeb` (`index.js`) exige `Authorization: Bearer <access_token>` e valida o token com `supabaseAuth.auth.getUser(token)`. O frontend injeta esse header num lugar só, em `jarvis-web/src/lib/api.js`, pegando o token da sessão via `supabase.auth.getSession()` (que renova sozinho se estiver vencido).

`app.use("/api", autenticarWeb)` protege o prefixo inteiro, não rota por rota — rota nova nasce autenticada. Marcar uma a uma foi exatamente o que deixou `exportar` e `revisar-categorias` abertas antes.

Rotas intencionalmente fora da auth: `GET /` (health check do UptimeRobot) e `POST /webhook` (a Evolution API não tem como mandar token — o filtro ali é `NUMERO_AUTORIZADO`, checado dentro do handler).

**Por quê:** ver abaixo.

## Antes: token estático `x-jarvis-token` (descontinuado)

Era um header `x-jarvis-token` comparado com `process.env.JARVIS_API_TOKEN`, e o frontend mandava o valor de `VITE_JARVIS_TOKEN`.

**O furo:** tudo com prefixo `VITE_` é inlinado no bundle JavaScript servido ao navegador. O token precisava estar lá para o frontend poder mandá-lo, então o "segredo" era público — bastava abrir o DevTools na Vercel, copiar o valor e chamar `/api/mensagem` à vontade, queimando crédito da OpenAI na conta do dono. Um segredo compartilhado entre servidor e navegador não é segredo; é ofuscação.

**Lição geral:** nenhuma variável `VITE_*` pode ser usada como credencial. Se o navegador precisa saber, o atacante também sabe. O que funciona é credencial por usuário, com expiração — e aí a verificação é feita por quem emitiu (o Supabase), não por comparação de string.

As variáveis `JARVIS_API_TOKEN` e `VITE_JARVIS_TOKEN` podem ser removidas do Railway e da Vercel; nenhum código as lê mais.

**Referências:** `index.js` (`autenticarWeb`), `jarvis-web/src/lib/api.js`, `services/supabase.js` (os dois clients), [[rls-e-chave-anon]]
