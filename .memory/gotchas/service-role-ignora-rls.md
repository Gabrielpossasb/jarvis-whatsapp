# service_role ignora RLS — a proteção do backend é código, não banco

**A pegadinha:** depois da migração 011 é tentador pensar "agora a RLS protege os dados". Protege no frontend. **No backend não protege nada**, porque `services/supabase.js` usa a chave `service_role`, que ignora RLS por definição — é para isso que ela existe (o webhook e o cron não têm usuário logado, então não teriam como passar por uma policy `TO authenticated`).

**Consequência hoje:** nenhuma, porque existe um usuário só. Qualquer query sem filtro retorna dados do único dono.

**Consequência no dia do multiusuário:** toda query do backend que esquecer `.eq("user_id", ...)` retorna ou escreve dados de **todos** os usuários, e a RLS não vai impedir. É o furo mais provável dessa migração, e não dá erro — só devolve dado demais.

**Como não cair:** ao ler/escrever qualquer tabela em `handlers/` ou `cron/`, a pergunta é "de quem é esse dado?". Se a resposta não estiver explícita na query, é bug esperando o segundo usuário. Ver [[caminho-para-multiusuario]].

**Onde:** `services/supabase.js` (client `supabase`), todos os `.from(...)` em `handlers/`, `services/` e `cron/`.
