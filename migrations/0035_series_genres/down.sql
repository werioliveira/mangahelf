-- Migration: 0035_series_genres (down)

DROP INDEX IF EXISTS idx_series_genres_genre;
DROP INDEX IF EXISTS idx_series_genres_series;
DROP INDEX IF EXISTS idx_genres_slug;
DROP TABLE IF EXISTS series_genres CASCADE;
DROP TABLE IF EXISTS genres CASCADE;
