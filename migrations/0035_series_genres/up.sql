-- Migration: 0035_series_genres
-- Tabela dedicada a generos (multi-valorado por serie), separada de tags (content_tags / series_tags).
-- Cada genero tem slug, label e cor. Uma serie pode ter varios generos via series_genres.

CREATE TABLE genres (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug        text NOT NULL UNIQUE,
    label       text NOT NULL,
    color       text NOT NULL DEFAULT '#6366f1',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS series_genres (
    series_id uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    genre_id  uuid NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
    PRIMARY KEY (series_id, genre_id)
);

CREATE INDEX IF NOT EXISTS idx_genres_slug ON genres(slug);
CREATE INDEX IF NOT EXISTS idx_series_genres_series ON series_genres(series_id);
CREATE INDEX IF NOT EXISTS idx_series_genres_genre ON series_genres(genre_id);
