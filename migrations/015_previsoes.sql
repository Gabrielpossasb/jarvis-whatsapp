-- ─────────────────────────────────────────────────────
-- Migração: contas planejadas da previsão financeira pessoal
-- ─────────────────────────────────────────────────────
-- Separada de `gastos` de propósito: aqui é só plano, nunca entra em total real.
-- A previsão automática (fixas e parcelas) continua saindo de `gastos`; uma linha
-- aqui existe quando o usuário mudou uma conta ou criou uma que ainda não apareceu
-- em extrato. Pode ser rodada mais de uma vez.

CREATE TABLE IF NOT EXISTS previsoes (
  -- "fixa:NOME" substitui a conta automática de mesmo nome; as criadas à mão usam UUID.
  id TEXT PRIMARY KEY,
  tipo TEXT NOT NULL DEFAULT 'fixa' CHECK (tipo IN ('fixa', 'orcamento')),
  nome TEXT NOT NULL,
  categoria TEXT,
  conta TEXT,
  valor NUMERIC NOT NULL DEFAULT 0 CHECK (valor >= 0),
  -- Períodos "AAAA-MM", inclusive. Nulo = sem começo ou sem fim.
  inicio TEXT,
  fim TEXT,
  -- Valor de um mês específico: {"2027-01": 120}. Vale até em conta cortada (última cobrança).
  ajustes JSONB NOT NULL DEFAULT '{}'::jsonb,
  dia_cobranca INTEGER CHECK (dia_cobranca BETWEEN 1 AND 31),
  dividido_com TEXT[] NOT NULL DEFAULT '{}',
  cortado BOOLEAN NOT NULL DEFAULT false,
  valor_antes NUMERIC,
  nota TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE previsoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS previsoes_authenticated ON previsoes;
CREATE POLICY previsoes_authenticated ON previsoes FOR ALL TO authenticated USING (true) WITH CHECK (true);
REVOKE ALL ON previsoes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON previsoes TO authenticated, service_role;
