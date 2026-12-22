-- ─────────────────────────────────────────────────────
-- Migração: Row Level Security em todas as tabelas
-- ─────────────────────────────────────────────────────
-- Até aqui nenhuma tabela tinha RLS. Como o frontend lê o Supabase direto do
-- navegador com a chave anon — e essa chave vai no bundle JavaScript servido
-- pela Vercel, ou seja, é pública por construção — qualquer pessoa que abrisse
-- o DevTools do app conseguia ler e escrever tudo: gastos pessoais, financeiro
-- do PSH, notas da faculdade.
--
-- O conserto tem dois lados, e os dois são necessários:
--
--   1. Aqui: RLS ligada em tudo, com acesso só para o papel `authenticated`.
--      A chave anon sozinha passa a não dar acesso a nada — ela só serve para
--      fazer login. Sem sessão válida, toda query volta vazia.
--
--   2. No backend: `services/supabase.js` passa a usar a SERVICE_ROLE_KEY, que
--      ignora RLS por definição. O bot do WhatsApp e os cron jobs não têm
--      usuário logado, então precisam desse caminho.
--
-- As policies abaixo são permissivas DENTRO da sessão autenticada (`true`),
-- porque hoje existe uma conta só. Não é o modelo multiusuário — é o modelo
-- de um usuário feito do jeito certo. O caminho para multiusuário (coluna
-- user_id + policies `user_id = auth.uid()`) está documentado em
-- .memory/decisions/caminho-para-multiusuario.md.

-- ── Tabelas de dados ────────────────────────────────────────────────
-- Um bloco por tabela: liga RLS e cria uma policy única para todas as
-- operações. FOR ALL cobre SELECT/INSERT/UPDATE/DELETE de uma vez.

DO $$
DECLARE
  t TEXT;
  tabelas TEXT[] := ARRAY[
    'tarefas',
    'gastos',
    'categorias',
    'faculdade_eventos',
    'faculdade_aulas',
    'faculdade_disciplinas',
    'estoque_produtos',
    'estoque_movimentacoes',
    'psh_lancamentos',
    'pending_states',
    'cron_logs',
    'app_config'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas LOOP
    -- to_regclass evita erro se alguma tabela ainda não existir neste ambiente
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'Tabela %  não existe, pulando', t;
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_authenticated', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      t || '_authenticated', t
    );
  END LOOP;
END $$;

-- ── Storage: ícones de produto ──────────────────────────────────────
-- A migração 008 liberou leitura E escrita para o anon neste bucket, com a
-- justificativa de que o app não tinha login. Agora tem.
--
-- Leitura continua pública de propósito: `icone_url` é usada direto num <img>,
-- que não manda header de autenticação. Ícone de fruta não é dado sensível.
-- Escrita passa a exigir sessão — antes qualquer um podia subir arquivo no
-- bucket do projeto.

DROP POLICY IF EXISTS "estoque_icones_select" ON storage.objects;
CREATE POLICY "estoque_icones_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'estoque-icones');

DROP POLICY IF EXISTS "estoque_icones_insert" ON storage.objects;
CREATE POLICY "estoque_icones_insert" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'estoque-icones');

DROP POLICY IF EXISTS "estoque_icones_update" ON storage.objects;
CREATE POLICY "estoque_icones_update" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'estoque-icones');

DROP POLICY IF EXISTS "estoque_icones_delete" ON storage.objects;
CREATE POLICY "estoque_icones_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'estoque-icones');
