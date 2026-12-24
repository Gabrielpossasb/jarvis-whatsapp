# Operação

Deploy, migrações, cron e manutenção do JARVIS. Para o que o projeto é e como rodar localmente, ver o [README](../README.md).

## Deploy

| Parte | Onde | Como |
|---|---|---|
| Backend | Render (Free) | Blueprint `render.yaml`, deploy automático a cada push |
| Frontend | Vercel | Build do Vite, variáveis `VITE_*` no painel |

Nenhuma credencial vai para o repositório. As variáveis do `.env.example` são configuradas nos painéis.

### Manter o servidor acordado

O plano gratuito do Render dorme após 15 minutos sem requisição, e dormindo ele não dispara lembrete. Rode uma vez no SQL Editor do Supabase, trocando o endereço:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'manter-jarvis-acordado',
  '*/5 * * * *',
  $$ select net.http_get(url := 'https://SEU_APP_AQUI.onrender.com/', timeout_milliseconds := 60000) $$
);
```

Conferir: `select status_code, created from net._http_response order by created desc limit 5;` (esperado: 200).

São 750 horas grátis por mês e um serviço ligado direto usa até 744. Um segundo serviço gratuito na mesma conta estoura a cota e suspende os dois. Se o processo reiniciar na hora de um aviso diário, `recuperarAvisosPerdidos` manda ao voltar (até 6 horas depois).

Na Evolution API, o webhook da instância aponta para `https://SEU_HOST/webhook` com o evento `messages.upsert`. O bot descarta qualquer remetente diferente de `NUMERO_AUTORIZADO`.

## Migrações

O runner (`scripts/migrate.js`) aplica os arquivos de `migrations/` em ordem de nome e registra o que rodou na tabela `schema_migrations`.

```bash
npm run migrate                # aplica as pendentes
npm run migrate -- --status    # lista, sem executar
npm run migrate -- --baseline  # marca as atuais como aplicadas, sem executar
```

`DATABASE_URL` precisa ser a URI do **Session pooler** (porta 5432). O Transaction pooler (6543) não mantém a sessão entre statements, então `BEGIN`/`COMMIT` e blocos PL/pgSQL quebram.

### Cuidado com `--baseline`

`--baseline` existe para adotar o runner num banco que já foi migrado à mão, e marca **todas** as migrações pendentes como aplicadas sem executar nenhuma. Se houver uma migração de verdade pendente, ela é silenciosamente pulada.

Num banco que nunca usou o runner e tem uma migração nova para aplicar, o caminho seguro é: rodar o SQL da migração nova pelo SQL Editor do Supabase, e só depois `--baseline` para sincronizar o rastreamento.

### Migração 011 e a ordem de implantação

A migração `011_rls_e_autenticacao.sql` liga Row Level Security em todas as tabelas. Depois dela, a chave anon não lê nada sem sessão autenticada, e o backend passa a depender de `SUPABASE_SERVICE_KEY`.

A ordem importa:

1. Criar o usuário em **Authentication > Users** no Supabase, com *Auto Confirm User* marcado. Sem ele não há como entrar no app depois.
2. Configurar `SUPABASE_SERVICE_KEY` no Render e no `.env` local. Pegue em **Project Settings > API > service_role**.
3. Aplicar a migração 011.
4. Fazer o deploy do backend e do frontend.

O passo 2 vem antes do 3 porque o backend usa a chave anon até essa variável existir. Se a RLS subir primeiro, toda query do bot volta **vazia e sem erro**: ele responde normalmente e não grava nada. Falha silenciosa é pior do que erro.

## Cron jobs

Todos registrados por `executarComLog` (`services/cron-logs.js`), que grava cada execução em `cron_logs`. Dá para auditar pelo banco se um lembrete rodou ou falhou, sem depender do log do Render. O fuso padrão é `America/Campo_Grande` (`config.js`).

| Job | Agendamento | O que faz |
|---|---|---|
| `resumo-diario` | hora configurável | Aulas, compromissos acadêmicos e tarefas do dia |
| `lembrete-gastos` | 21h | Push com o que já foi anotado no dia, lembrando do que faltou |
| `lembretes` | a cada 5 min | Lembretes de tarefa com hora marcada |
| `eventos-proximos` | 18:00 | Provas e atividades em 1, 3 e 7 dias |
| `tarefas-vencidas` | 20:00 | Cobra o que venceu |
| `tarefas-esquecidas` | segunda, 09:00 | Tarefas antigas sem movimentação |
| `limpar-estados` | 00:01 | Remove `pending_states` antigos |
| `limpar-logs` | 00:05 | Remove `cron_logs` antigos |
| `eventos-passados` | 00:10 | Conclui eventos de faculdade já ocorridos |

`iniciarCronJobs` e `atualizarCronJobs` leem horário e fuso da tabela `configuracoes`, editável pelo frontend em `/api/config`, então dá para reconfigurar sem reiniciar o processo.

## Chaves e o que é público

| Credencial | Onde vive | Exposição |
|---|---|---|
| `VITE_SUPABASE_KEY` (anon) | Bundle do frontend | Pública por construção. Só é segura porque a RLS está ligada |
| `SUPABASE_SERVICE_KEY` | Render | Ignora RLS. Acesso total ao banco, nunca no frontend |
| `DATABASE_URL` | Local, para migrar | Acesso total ao banco |
| `OPENAI_API_KEY` | Render | Gasto direto em dinheiro |

A chave anon ter circulado em prints e deploys não é problema depois da 011. As outras três nunca podem vazar.

Detalhe importante: a `service_role` ignora RLS **por definição**. No backend a proteção dos dados é o código, não o banco. Hoje isso é inofensivo porque existe um usuário só, mas é o ponto a vigiar se o projeto virar multiusuário.

## Capturas para o README

O README tem um bloco de três imagens comentado, esperando os arquivos `docs/tela-chat.png`, `docs/tela-financeiro.png` e `docs/tela-faculdade.png`.

Para gerar, rode o build em vez do servidor de desenvolvimento, para fotografar o que vai ao ar:

```bash
cd jarvis-web
npm run build
npm run preview
```

Antes de fotografar, no console do navegador:

```js
const s = document.createElement("style");
s.textContent = "html{scrollbar-width:none} ::-webkit-scrollbar{width:0;height:0;display:none}";
document.head.appendChild(s);
document.fonts.status; // precisa ser "loaded"
[...document.images].every(i => i.naturalWidth > 0); // precisa ser true
```

As três capturas precisam ter exatamente a mesma dimensão, senão a fileira desalinha no GitHub.

**Atenção com dados reais.** O app fala com o Supabase de produção, então as telas mostram gastos, financeiro do negócio e notas de verdade. Antes de publicar, use dados fictícios ou cubra os valores.

## Gravação da demo

```bash
cd jarvis-web
npm run demo:login     # uma vez, salva a sessão em .demo-perfil/
npm run demo:gravar    # grava docs/demo/demo.webm
```

O script (`jarvis-web/scripts/gravar-demo.mjs`) envia `docs/demo/comprovante-exemplo.png`, que é fictício, espera a resposta e navega por Gastos e Financeiro. O comprovante vira um gasto real no banco: apague na aba Gastos depois de gravar.

## Testes manuais

O roteiro de verificação manual dos fluxos de conversa está em [TESTES.md](../TESTES.md), na raiz. Parte dele já foi executada e algumas seções citam migrações antigas como pendentes.
