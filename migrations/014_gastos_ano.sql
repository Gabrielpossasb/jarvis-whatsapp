-- ─────────────────────────────────────────────────────
-- Migração: ano dos lançamentos pessoais
-- ─────────────────────────────────────────────────────
-- `gastos` só guardava o nome do mês ("Janeiro") e o dia ("05/jan"). Na virada
-- do ano, janeiro de 2027 apareceria somado com janeiro de 2026.
-- Pode ser rodada mais de uma vez.

ALTER TABLE gastos ADD COLUMN IF NOT EXISTS ano integer;

-- O JARVIS começou a ser usado em maio de 2026: tudo que existe é de 2026.
UPDATE gastos SET ano = 2026 WHERE ano IS NULL;

-- Trigger e não código: o lançamento entra pelo chat, pelo WhatsApp e pela
-- importação de extrato, e cada caminho novo esqueceria de preencher.
-- Fatura pode ser do mês seguinte, por isso até 2 meses à frente é futuro; o
-- resto é passado. Mesma regra de anoDoMes() em utils/date.js.
CREATE OR REPLACE FUNCTION gastos_definir_ano() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  hoje date := (now() AT TIME ZONE 'America/Campo_Grande')::date;
  dif integer := array_position(ARRAY['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
    'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'], NEW.mes) - extract(month FROM hoje)::integer;
BEGIN
  IF NEW.ano IS NULL THEN
    NEW.ano := extract(year FROM hoje)::integer
      + CASE WHEN dif > 2 THEN -1 WHEN dif <= -10 THEN 1 ELSE 0 END;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_gastos_definir_ano ON gastos;
CREATE TRIGGER trg_gastos_definir_ano BEFORE INSERT ON gastos
  FOR EACH ROW EXECUTE FUNCTION gastos_definir_ano();

-- Conferência: quantos lançamentos por ano e mês.
SELECT ano, mes, count(*) AS lancamentos FROM gastos GROUP BY ano, mes ORDER BY ano, min(id::text);
