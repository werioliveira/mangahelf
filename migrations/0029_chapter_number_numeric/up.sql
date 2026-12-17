-- Migration: 0029_chapter_number_numeric (zero-downtime)
-- Permite numeros de capitulo decimais (ex.: 10.5).
--
-- Estrategia zero-downtime (evita ACCESS EXCLUSIVE lock em tabela grande):
--   1. Adiciona nova coluna number_numeric (nullable, sem rewrite da tabela)
--   2. Backfill em lotes (evita lock prolongado)
--   3. [PROXIMA MIGRACAO] Aplicacao passa a ler/escrever number_numeric
--   4. [PROXIMA MIGRACAO] DROP COLUMN number; ALTER COLUMN number_numeric RENAME TO number
--
-- Execute este arquivo e depois o proximo migration apos deploy do codigo.

-- Passo 1: adicionar nova coluna (metadata-only, instantaneo)
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS number_numeric numeric;

-- Passo 2: backfill em lotes de 10000 (evita lock longo)
DO $$
DECLARE
  batch_size CONSTANT int := 10000;
  total_updated int;
BEGIN
  LOOP
    UPDATE chapters
    SET number_numeric = number::numeric
    WHERE id IN (
      SELECT id FROM chapters
      WHERE number_numeric IS NULL
      LIMIT batch_size
    );
    GET DIAGNOSTICS total_updated = ROW_COUNT;
    EXIT WHEN total_updated = 0;
  END LOOP;
END $$;

-- Passo 3: criar indice na nova coluna (sem CONCURRENTLY porque roda dentro de transacao no startup)
CREATE INDEX IF NOT EXISTS idx_chapters_series_number_numeric
  ON chapters (series_id, number_numeric);

COMMENT ON COLUMN chapters.number_numeric IS 'Numero do capitulo (suporta decimais). Substitui number apos migracao completa.';