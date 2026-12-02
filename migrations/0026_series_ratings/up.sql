-- Migration: 0026_series_ratings
-- Sistema de avaliacoes (estrelas) de series por usuario autenticado.
-- Uma avaliacao por usuario (1 a 5 estrelas), com contagem e media em cache em series.

CREATE TABLE IF NOT EXISTS series_ratings (
    series_id  uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating     smallint NOT NULL CHECK (rating >= 1 AND rating <= 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (series_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_series_ratings_series ON series_ratings(series_id);
CREATE INDEX IF NOT EXISTS idx_series_ratings_user ON series_ratings(user_id);

-- Colunas de cache de agregacao na tabela series (atualizadas pelo servico)
ALTER TABLE series ADD COLUMN IF NOT EXISTS rating_avg numeric(3,2);
ALTER TABLE series ADD COLUMN IF NOT EXISTS rating_count int NOT NULL DEFAULT 0;

-- Sincroniza o cache com avaliacoes ja existentes, se houver
UPDATE series s
SET rating_count = COALESCE(r.cnt, 0),
    rating_avg   = COALESCE(round(r.avg::numeric, 2)::numeric(3,2), 0)
FROM (
    SELECT series_id, count(*) AS cnt, avg(rating)::numeric AS avg
    FROM series_ratings
    GROUP BY series_id
) r
WHERE s.id = r.series_id;
