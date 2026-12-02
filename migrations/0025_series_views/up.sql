-- Migration: 0025_series_views
-- Contagem de views/leituras por serie para alimentar o ranking.
-- Uma view e registrada a cada leitura de capitulo (GET /chapters/{id}/pages).

CREATE TABLE IF NOT EXISTS series_views (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    series_id  uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
    viewed_at  timestamptz NOT NULL DEFAULT now(),
    ip         text,
    user_agent text
);

CREATE INDEX IF NOT EXISTS idx_series_views_series_viewed ON series_views(series_id, viewed_at);
CREATE INDEX IF NOT EXISTS idx_series_views_viewed ON series_views(viewed_at);
