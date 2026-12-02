-- Migration: 0027_reading_history
-- Historico de leitura por usuario: ultimo capitulo lido, progresso e data.

CREATE TABLE IF NOT EXISTS reading_history (
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chapter_id   uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    series_id    uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    progress     numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    last_read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_reading_history_user ON reading_history(user_id, last_read_at DESC);
CREATE INDEX IF NOT EXISTS idx_reading_history_series ON reading_history(series_id);