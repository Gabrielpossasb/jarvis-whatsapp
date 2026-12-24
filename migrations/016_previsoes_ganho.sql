-- ─────────────────────────────────────────────────────
-- Migração: ganhos planejados na tabela `previsoes`
-- ─────────────────────────────────────────────────────
-- Com algum ganho planejado no mês, ele toma o lugar da média de ganhos.
-- Pode ser rodada mais de uma vez.

ALTER TABLE previsoes DROP CONSTRAINT IF EXISTS previsoes_tipo_check;
ALTER TABLE previsoes ADD CONSTRAINT previsoes_tipo_check CHECK (tipo IN ('fixa', 'orcamento', 'ganho'));
