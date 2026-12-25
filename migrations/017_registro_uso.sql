-- ─────────────────────────────────────────────────────
-- Migração: registro do que acontece com cada mensagem (diagnóstico)
-- ─────────────────────────────────────────────────────
-- Guarda o que foi dito, como ficou, a resposta e o erro, por aparelho. Só o
-- servidor (service_role) lê e grava; o site passa por /api/registro, com login.
-- Apagado sozinho depois de 14 dias (cron limpar-logs). Pode ser rodada mais de uma vez.

CREATE TABLE IF NOT EXISTS registro_uso (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  aparelho TEXT,
  etapa TEXT NOT NULL,
  dados JSONB NOT NULL DEFAULT '{}'::jsonb,
  erro TEXT,
  ms INTEGER
);

CREATE INDEX IF NOT EXISTS registro_uso_criado_em ON registro_uso (criado_em DESC);

ALTER TABLE registro_uso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON registro_uso FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON registro_uso TO service_role;
