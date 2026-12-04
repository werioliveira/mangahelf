-- Migration: 0034_series_genre
-- Adiciona campo genre (single) na tabela series para classificacao de genero (acao, fantasia, etc.)
-- Separado de tags (content_tags / series_tags) que sao multivalorados (+18, ecchi, etc.)

ALTER TABLE series
ADD COLUMN IF NOT EXISTS genre text;

CREATE INDEX IF NOT EXISTS idx_series_genre ON series(genre);
