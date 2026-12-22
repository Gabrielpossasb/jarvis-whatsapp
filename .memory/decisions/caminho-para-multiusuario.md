# Caminho para multiusuário

**Status:** não implementado. Documento de planejamento, escrito em 01/10/2026 enquanto o projeto ainda tem um usuário só. Objetivo: quando chegar a hora, não redescobrir o que já foi pensado.

## A conclusão principal

**RLS não é obstáculo para multiusuário — é o pré-requisito.** Sem ela, "mais de uma pessoa usando" significa todo mundo vendo os dados de todo mundo. A migração 011 ([[rls-e-chave-anon]]) já fez a parte estrutural; falta só trocar a condição das policies.

## O atalho que NÃO deve ser tomado

Durante a discussão, a primeira ideia foi "tirar o Supabase do navegador e passar tudo pelo backend com o `JARVIS_API_TOKEN`". **Esse caminho foi rejeitado**, por dois motivos:

1. O token estático era público de qualquer forma (vai no bundle `VITE_*`) — não protegia nada. Ver [[autenticacao-rotas]].
2. Um token compartilhado prova que a requisição veio do app, não **quem** a fez. Com vários usuários, o backend teria que filtrar por usuário à mão em cada query — e basta esquecer um `.eq("user_id", ...)` num endpoint para vazar dado de um usuário para outro.

O caminho certo é Supabase Auth + RLS, porque aí o isolamento é garantido pelo Postgres. Um bug no frontend não consegue furar.

## O que falta fazer, em ordem

1. **Coluna `user_id UUID REFERENCES auth.users` em cada tabela de dados**, com backfill apontando para a conta atual. Fazer isso *antes* de ter o segundo usuário — depois é migração de dados com ambiguidade.

2. **Trocar as policies** de `USING (true)` para `USING (user_id = auth.uid())`, com `WITH CHECK (user_id = auth.uid())` no insert. Uma migração, mecânica.

3. **Cadastro de usuário.** Hoje a conta é criada na mão pelo painel do Supabase e a tela de login não tem "criar conta". Decidir se vira auto-serviço ou convite.

4. **Mapear número de WhatsApp → usuário.** Hoje é `NUMERO_AUTORIZADO`, um número só, checado dentro do handler. Vira uma tabela (`usuarios_whatsapp`: jid → user_id) e o `processarMensagem` passa a resolver o `user_id` do remetente e carregá-lo por todo o fluxo. **É a parte mais trabalhosa**, porque hoje nenhuma função do webhook recebe "de quem é esse dado" — está implícito.

5. **Cron jobs por usuário.** `cron/jobs.js` assume um dono: um resumo diário, um horário, um fuso. Vira um loop por usuário, e `configuracoes` (hora do lembrete, timezone) passa a ser por usuário em vez de global.

6. **Limite de uso da OpenAI por usuário.** Com um usuário, cada mensagem é a conta do dono. Com vinte, alguém manda cinquenta PDFs e a fatura é do dono do projeto. Precisa de teto por conta — não existe nada disso hoje.

## A decisão de modelagem que vem antes de tudo: o PSH

Estoque e financeiro da Polpa Santa Helena são dados *pessoais do dono* ou de um **negócio com mais de uma pessoa**? Se mais de uma pessoa mexe no mesmo estoque, aquilo não é dado por usuário — é dado de uma organização, e o modelo passa a ser `user → membro de org → dados da org`, com `org_id` nas tabelas de estoque em vez de `user_id`.

**Decidir isso antes de escrever as policies.** Errar aqui custa uma migração dolorosa depois, porque muda a chave de particionamento das tabelas de estoque.

## O ponto cego que não some

`service_role` ignora RLS. O backend (webhook, cron, rotas `/api`) usa essa chave, então **ali a RLS não protege nada** — é código. No dia do multiusuário, cada query do backend precisa filtrar por `user_id` explicitamente, e é exatamente onde um esquecimento vaza dado entre contas. Ver [[service-role-ignora-rls]].

**Referências:** `migrations/011_rls_e_autenticacao.sql`, `config.js` (`NUMERO_AUTORIZADO`), `cron/jobs.js`, `handlers/webhook.js`
