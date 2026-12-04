-- Migration: 0034_series_genre (down)

ALTER TABLE series
DROP COLUMN IF EXISTS genre;

DROP INDEX IF EXISTS idx_series_genre;
