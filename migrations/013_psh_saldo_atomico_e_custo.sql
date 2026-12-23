-- ─────────────────────────────────────────────────────
-- Migração: saldo calculado no banco e custo congelado na venda (PSH)
-- ─────────────────────────────────────────────────────
-- 1. O app lia o saldo, calculava e gravava o resultado ("ficou 10"). Com dois
--    aparelhos abertos, um apagava a venda do outro; e se a segunda gravação
--    falhasse, a venda ficava no financeiro sem baixar o estoque.
-- 2. O lucro usava o preço de compra ATUAL do produto: mudar o preço mudava o
--    lucro dos meses passados, e remover o produto zerava o custo dele.
-- 3. A data do lançamento era a de UTC: venda depois das 20h caía no dia
--    seguinte (e, no último dia do mês, no mês seguinte).
--
-- Pode rodar mais de uma vez. O app antigo continua funcionando depois dela;
-- o app novo depende dela.

-- ── 1. Custo congelado em cada venda ─────────────────────────────
ALTER TABLE psh_lancamentos ADD COLUMN IF NOT EXISTS custo_unitario numeric;

-- Vendas antigas não guardaram o custo da época: o cadastrado hoje é a melhor
-- estimativa disponível.
UPDATE psh_lancamentos l
   SET custo_unitario = p.preco_compra
  FROM estoque_produtos p
 WHERE p.id = l.produto_id
   AND l.tipo = 'venda'
   AND l.custo_unitario IS NULL
   AND p.preco_compra IS NOT NULL;

-- ── 2. Datas no fuso de Campo Grande ─────────────────────────────
-- Só corrige linha cuja data ainda é exatamente a que o banco gerou em UTC;
-- data ajustada à mão fica como está.
UPDATE psh_lancamentos l
   SET data = (m.criado_em::timestamptz AT TIME ZONE 'America/Campo_Grande')::date
  FROM estoque_movimentacoes m
 WHERE m.id = l.movimentacao_id
   AND l.data = (m.criado_em::timestamptz AT TIME ZONE 'UTC')::date
   AND l.data <> (m.criado_em::timestamptz AT TIME ZONE 'America/Campo_Grande')::date;

ALTER TABLE psh_lancamentos
  ALTER COLUMN data SET DEFAULT (now() AT TIME ZONE 'America/Campo_Grande')::date;

CREATE OR REPLACE FUNCTION psh_lancamento_de_movimentacao()
RETURNS TRIGGER AS $$
DECLARE
  prod estoque_produtos%ROWTYPE;
BEGIN
  IF NEW.tipo NOT IN ('venda', 'entrada') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO prod FROM estoque_produtos WHERE id = NEW.produto_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO psh_lancamentos
    (tipo, descricao, valor, data, pessoa, produto_id, quantidade, movimentacao_id, custo_unitario)
  VALUES
    (CASE WHEN NEW.tipo = 'venda' THEN 'venda' ELSE 'compra' END,
     prod.nome,
     NEW.quantidade * COALESCE(CASE WHEN NEW.tipo = 'venda' THEN prod.preco ELSE prod.preco_compra END, 0),
     (NEW.criado_em::timestamptz AT TIME ZONE 'America/Campo_Grande')::date,
     NEW.pessoa, NEW.produto_id, NEW.quantidade, NEW.id,
     CASE WHEN NEW.tipo = 'venda' THEN prod.preco_compra END)
  ON CONFLICT (movimentacao_id) WHERE movimentacao_id IS NOT NULL DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Venda feita antes de cadastrar o preço de compra ganha o custo quando ele é
-- informado pela primeira vez. Mudanças seguintes não mexem no passado.
CREATE OR REPLACE FUNCTION psh_completar_custo()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE psh_lancamentos
     SET custo_unitario = NEW.preco_compra
   WHERE produto_id = NEW.id AND tipo = 'venda' AND custo_unitario IS NULL;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_psh_completar_custo ON estoque_produtos;
CREATE TRIGGER trg_psh_completar_custo
  AFTER UPDATE OF preco_compra ON estoque_produtos
  FOR EACH ROW
  WHEN (OLD.preco_compra IS NULL AND NEW.preco_compra IS NOT NULL)
  EXECUTE FUNCTION psh_completar_custo();

-- ── 3. Movimentação e saldo numa operação só ─────────────────────
-- Recebe [{ produto_id, tipo, quantidade, local, pessoa, observacao }].
-- Ou grava tudo, ou não grava nada. Devolve os produtos com o saldo novo.
-- Saldo negativo é permitido de propósito: sinaliza transferência ou entrada
-- que ainda falta lançar.
CREATE OR REPLACE FUNCTION psh_registrar_movimentacoes(p_itens jsonb)
RETURNS SETOF estoque_produtos AS $$
DECLARE
  i record;
  prod estoque_produtos%ROWTYPE;
  v_obs text;
  d_freezer numeric;
  d_camara numeric;
BEGIN
  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Nenhum item para registrar';
  END IF;

  -- Trava em ordem fixa: dois lotes ao mesmo tempo esperam um pelo outro em vez
  -- de se bloquearem.
  PERFORM 1 FROM estoque_produtos
    WHERE id IN (SELECT (x->>'produto_id')::uuid FROM jsonb_array_elements(p_itens) x)
    ORDER BY id FOR UPDATE;

  FOR i IN
    SELECT produto_id, tipo, quantidade, COALESCE(local, 'freezer') AS local, pessoa, observacao
      FROM jsonb_to_recordset(p_itens)
        AS t(produto_id uuid, tipo text, quantidade numeric, local text, pessoa text, observacao text)
  LOOP
    SELECT * INTO prod FROM estoque_produtos WHERE id = i.produto_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto não encontrado: %', i.produto_id;
    END IF;
    IF i.local NOT IN ('freezer', 'camara_fria') THEN
      RAISE EXCEPTION 'Local inválido: %', i.local;
    END IF;
    IF i.quantidade IS NULL OR i.quantidade < 0 OR (i.quantidade = 0 AND i.tipo IS DISTINCT FROM 'contagem') THEN
      RAISE EXCEPTION 'Quantidade inválida para %', prod.nome;
    END IF;

    v_obs := i.observacao;
    d_freezer := 0;
    d_camara := 0;

    IF i.tipo = 'transferencia' THEN
      i.local := 'freezer';
      d_freezer := i.quantidade;
      d_camara := -i.quantidade;
    ELSIF i.tipo IN ('entrada', 'venda', 'consumo', 'contagem') THEN
      IF i.local = 'freezer' THEN
        d_freezer := CASE i.tipo WHEN 'entrada' THEN i.quantidade
                                 WHEN 'contagem' THEN i.quantidade - prod.estoque_atual
                                 ELSE -i.quantidade END;
      ELSE
        d_camara := CASE i.tipo WHEN 'entrada' THEN i.quantidade
                                WHEN 'contagem' THEN i.quantidade - prod.estoque_atual_camara
                                ELSE -i.quantidade END;
      END IF;
    ELSE
      RAISE EXCEPTION 'Tipo inválido: %', i.tipo;
    END IF;

    IF i.tipo = 'contagem' AND v_obs IS NULL THEN
      v_obs := format('era %s %s → agora %s %s',
        replace(round(CASE WHEN i.local = 'freezer' THEN prod.estoque_atual ELSE prod.estoque_atual_camara END::numeric, 1)::text, '.', ','),
        prod.unidade, replace(round(i.quantidade, 1)::text, '.', ','), prod.unidade);
    END IF;

    INSERT INTO estoque_movimentacoes (produto_id, tipo, quantidade, local, pessoa, observacao, criado_em)
    VALUES (i.produto_id, i.tipo, i.quantidade, i.local, NULLIF(trim(i.pessoa), ''), NULLIF(trim(v_obs), ''), now());

    UPDATE estoque_produtos
       SET estoque_atual = estoque_atual + d_freezer,
           estoque_atual_camara = estoque_atual_camara + d_camara
     WHERE id = i.produto_id;
  END LOOP;

  RETURN QUERY SELECT * FROM estoque_produtos
    WHERE id IN (SELECT (x->>'produto_id')::uuid FROM jsonb_array_elements(p_itens) x);
END;
$$ LANGUAGE plpgsql;

REVOKE ALL ON FUNCTION psh_registrar_movimentacoes(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION psh_registrar_movimentacoes(jsonb) TO authenticated, service_role;

-- Faz a API do Supabase enxergar a função e a coluna novas na hora.
NOTIFY pgrst, 'reload schema';
