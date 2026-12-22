# JARVIS

Assistente pessoal com IA: você manda um texto, um áudio ou uma foto, e vira dado organizado em gastos, tarefas, faculdade e estoque.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.18-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8.0-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-GPT--4o-412991?logo=openai&logoColor=white)
![Testes](https://img.shields.io/badge/jest-67%20testes-brightgreen)
![Licença](https://img.shields.io/badge/licença-MIT-blue)

<!-- TODO: gerar as capturas e descomentar este bloco. Ver docs/OPERACAO.md, seção "Capturas para o README".
<p align="center">
  <img src="docs/tela-chat.png" width="32%" alt="Chat do assistente respondendo ao envio de um comprovante, com valor e categoria já preenchidos" />
  <img src="docs/tela-financeiro.png" width="32%" alt="Dashboard financeiro com total do mês e gastos agrupados por categoria" />
  <img src="docs/tela-faculdade.png" width="32%" alt="Grade semanal de aulas com provas e trabalhos marcados no calendário" />
</p>
-->

## O que é

Registrar um gasto em qualquer app leva vinte segundos de formulário: abrir, achar o botão, escolher categoria, digitar. Por isso quase ninguém registra, e no fim do mês não existe dado para analisar.

O JARVIS troca o formulário por conversa. A mensagem em linguagem natural (texto, áudio, foto de comprovante ou PDF de extrato) é classificada e convertida em registro estruturado no Postgres. São quatro domínios: finanças pessoais, tarefas com recorrência e lembrete, calendário acadêmico com notas, e o estoque de um negócio real de polpas de fruta.

É um projeto de uso pessoal, e isso define o escopo: não há cadastro aberto na tela de login, e o canal de WhatsApp responde a um único número autorizado. O app web é a interface completa.

## Decisões técnicas

**Gate de regex antes de cada chamada de IA.** Toda mensagem passa primeiro por uma checagem síncrona de padrão que decide se o assunto pertence ao domínio (ver `ehSobreFaculdade` em `handlers/faculdade.js`). Só então o modelo é chamado para extrair o JSON. A maioria das mensagens não precisa de IA, e cada requisição custa dinheiro e latência.

**Todo extrator de IA tem uma saída formal de "não sei".** `extrairDados` classifica como `nao_entendi` e `extrairEventoFaculdadeIA` tem o modo `nao_suportado`, que faz o fluxo responder e parar em vez de cair no classificador genérico. Sem essa saída o modelo encaixa a mensagem no campo mais parecido do schema disponível e grava dado errado com confiança total, que é pior do que não responder, porque ninguém percebe.

**A média da faculdade nunca é calculada em JavaScript.** Cada disciplina guarda sua fórmula em texto livre na coluna `formula_media`, incluindo lógica condicional do tipo "o exame final substitui a menor nota". `calcularMediaFaculdadeIA` manda fórmula mais notas para o modelo interpretar sob demanda. Codificar isso significaria um ramo de `if` por professor.

**O lançamento financeiro do estoque é criado por trigger no banco, não em código.** `trg_psh_lancamento_de_movimentacao` (`migrations/010_psh_financeiro.sql`) dispara a cada insert em `estoque_movimentacoes` e gera a receita da venda ou o custo da entrada. Existem três caminhos que gravam movimentação (dois no frontend, um no chat), e cada caminho novo esqueceria de lançar o financeiro.

**Saldo de estoque pode ficar negativo, de propósito.** Vender antes de registrar a transferência da câmara fria é rotina, e o número negativo é justamente o sinal de que falta lançar a entrada. O `Math.max(0, ...)` que existia truncava essa informação e fazia a transferência seguinte somar sobre um valor errado, então o estoque nunca fechava. Hoje a interface avisa em âmbar, sem bloquear.

**Estado de confirmação persistido no Postgres, não em memória.** Fluxos que afetam várias linhas de uma vez (importar extrato, plano de ensino, eventos em lote) param e pedem confirmação. O Render reinicia o processo a cada deploy, então um `Map` em RAM perderia a confirmação no meio da conversa. A RAM é cache de leitura; a tabela `pending_states` é a verdade.

**Nenhuma variável `VITE_*` pode ser credencial.** A API era protegida por um token estático que o frontend precisava conhecer para enviar, e tudo que o frontend conhece vai no bundle servido ao navegador. O segredo era público. Hoje a autenticação é o JWT da sessão do Supabase, validado no backend, e os dados são protegidos por Row Level Security: sem sessão, a query volta vazia mesmo com a chave anon em mãos.

## Stack

| Camada | Tecnologia |
|---|---|
| Backend | Node.js, Express 4.18, hospedado no Render |
| Frontend | React 19.2, Vite 8.0, Tailwind 3.4, React Router 7.16, PWA, hospedado na Vercel |
| Banco | Supabase (Postgres) com Row Level Security e migrações SQL numeradas |
| Autenticação | Supabase Auth, sessão JWT validada no backend |
| IA | OpenAI 4.28: GPT-4o-mini (texto), GPT-4o (visão), Whisper (áudio) |
| Agendamento | node-cron 3.0, com registro de cada execução na tabela `cron_logs` |
| Notificações | OneSignal (push no navegador e no PWA) |
| WhatsApp | Evolution API via webhook, canal secundário |
| Testes | Jest 30.4 (backend), Playwright 1.62 (layout do frontend) |

## Como funciona

```mermaid
flowchart LR
    APP[App web / PWA] -->|Bearer JWT| WH[processarMensagem]
    WA[WhatsApp] -.->|webhook| WH
    WH --> GATE{vale chamar a IA?}
    GATE -->|não| DOM
    GATE -->|sim| AI[OpenAI]
    AI --> DOM[gastos, tarefas,<br/>faculdade, estoque]
    DOM --> DB[(Supabase)]
    DOM --> OUT[resposta]
    OUT --> APP
    CRON[cron jobs] --> DB
```

O app e o WhatsApp entram pela mesma função `processarMensagem` (`handlers/webhook.js`), então uma funcionalidade nova nasce nos dois canais. O canal muda só o formato da resposta: o app recebe `{ texto, opcoes }` e renderiza botões clicáveis, o WhatsApp recebe texto puro, porque o conector Baileys da Evolution API não suporta botões interativos.

## Como rodar

**Pré-requisitos:** Node.js 18 ou superior (o código usa `fetch` global, em `services/push.js` e `services/usage.js`), um projeto no Supabase e uma chave da OpenAI. A Evolution API é opcional e serve apenas ao canal de WhatsApp.

```bash
git clone https://github.com/Gabrielpossasb/jarvis-whatsapp.git
cd jarvis-whatsapp

cp .env.example .env     # preencha com suas chaves
npm install
npm run migrate          # cria as tabelas e aplica a RLS
npm start                # http://localhost:3000
```

App web, em outro terminal:

```bash
cd jarvis-web
cp .env.example .env
npm install
npm run dev              # http://localhost:5173
```

O acesso é por login. Crie o usuário em **Authentication > Users** no painel do Supabase, marcando *Auto Confirm User*. Não existe cadastro aberto na tela de login.

### Scripts

Na raiz:

| Comando | O que faz |
|---|---|
| `npm start` | Sobe o servidor Express e agenda os cron jobs |
| `npm test` | Jest, 67 testes em 5 suítes |
| `npm run migrate` | Aplica as migrações SQL pendentes |
| `npm run migrate -- --status` | Lista o que já foi aplicado, sem executar |

Em `jarvis-web/`:

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento do Vite |
| `npm run build` | Build de produção |
| `npm run preview` | Serve o build localmente |
| `npm run lint` | ESLint |
| `npm run test:e2e` | Playwright, testes de layout em 390x844 e 1280x800 |
| `npm run test:e2e:ui` | O mesmo, com a interface do Playwright |
| `npm run demo:login` | Abre o Chrome para salvar a sessão usada na gravação da demo |
| `npm run demo:gravar` | Grava `docs/demo/demo.webm` enviando um comprovante fictício |

### Variáveis de ambiente

Backend (`.env` na raiz):

| Variável | Para que serve |
|---|---|
| `OPENAI_API_KEY` | Extração de dados, visão e transcrição |
| `OPENAI_ADMIN_KEY` | Opcional, só para a tela de custo em `GET /api/uso` |
| `SUPABASE_URL` | URL do projeto |
| `SUPABASE_KEY` | Chave anon, usada apenas para validar o JWT de quem chama `/api` |
| `SUPABASE_SERVICE_KEY` | Chave `service_role`, ignora RLS. Usada pelo webhook e pelos cron jobs, que não têm usuário logado |
| `DATABASE_URL` | Conexão Postgres direta, usada só por `npm run migrate` |
| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE` | Conector do WhatsApp, opcionais |
| `NUMERO_AUTORIZADO` | Único número que o bot atende, no formato JID |
| `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` | Push |
| `PORT` | Porta do Express, 3000 por padrão |

Frontend (`jarvis-web/.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY`, `VITE_JARVIS_URL`, `VITE_ONESIGNAL_APP_ID`.

Tudo que tem prefixo `VITE_` vai no bundle servido ao navegador e é público. Nenhuma dessas variáveis pode ser uma credencial.

## Estrutura de pastas

```
JARVIS/
├── index.js              # rotas Express e middleware de autenticação
├── config.js             # env, fuso horário e nomes dos modelos de LLM
├── state.js              # caches em RAM das confirmações em andamento
├── handlers/             # lógica de conversa
│   ├── webhook.js        # processarMensagem, núcleo dos dois canais
│   ├── faculdade.js      # eventos, notas e grade
│   ├── estoque.js        # movimentações
│   └── psh.js            # financeiro do negócio
├── services/             # openai, supabase, evolution, push, pending-states
├── cron/jobs.js          # 8 jobs agendados, todos registrados em cron_logs
├── utils/                # datas no fuso do projeto, similaridade, cores
├── migrations/           # SQL numerado, aplicado por scripts/migrate.js
├── tests/                # Jest
├── docs/                 # operação e material da demo
└── jarvis-web/           # app React, projeto Node independente
    ├── e2e/              # Playwright
    ├── scripts/          # gravação da demo
    └── src/
        ├── pages/        # Chat, Tarefas, Gastos, Financeiro, Estoque, Faculdade, Configurações, Login
        ├── components/   # Header, Sidebar, Modal
        ├── contexts/     # autenticação e header
        └── lib/          # clientes do Supabase e da API
```

Operação, deploy e procedimento de migração estão em [docs/OPERACAO.md](docs/OPERACAO.md).

## Testes

```bash
npm test                     # backend
cd jarvis-web && npm run test:e2e   # layout no navegador
```

A suíte do backend cobre o que quebra em silêncio: detecção de transações duplicadas na importação de extrato, contagem e movimentação de estoque (incluindo saldo negativo, que é comportamento esperado), eventos de faculdade únicos e em intervalo de datas, e as funções puras de parse e cálculo de datas. Nenhum teste chama a OpenAI nem escreve no Supabase real.

Os testes de Playwright são de leitura apenas: navegam e medem, mas nunca clicam em algo que grave, porque a página fala com o Supabase de produção e um clique em "Registrar" criaria movimentação de estoque de verdade.

## Licença

[MIT](LICENSE)
