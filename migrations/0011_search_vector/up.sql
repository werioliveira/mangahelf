-- Adiciona coluna de busca full-text (tsvector) à tabela series
-- e índice GIN para busca por texto (português).
ALTER TABLE series
  ADD COLUMN search_vector tsvector
    GENERATED ALWAYS AS (
      setweight(to_tsvector('portuguese', coalesce(title, '')), 'A') ||
      setweight(to_tsvector('portuguese', coalesce(synopsis, '')), 'B')
    ) STORED;

CREATE INDEX idx_series_search_vector ON series USING GIN (search_vector);
