-- A 011 ligou a RLS e criou a policy "<tabela>_authenticated", mas não removeu
-- policies que já existiam (criadas à mão no painel). Policies se somam com OR:
-- basta uma antiga liberando o anon para a tabela continuar pública.
-- Só mexe em regras de acesso, não em dados.

DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'tarefas', 'gastos', 'categorias', 'faculdade_eventos', 'faculdade_aulas',
        'faculdade_disciplinas', 'estoque_produtos', 'estoque_movimentacoes',
        'psh_lancamentos', 'pending_states', 'cron_logs', 'app_config'
      )
      AND policyname <> tablename || '_authenticated'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- Conferência: deve sobrar uma linha por tabela, todas com {authenticated}.
SELECT tablename, policyname, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;
