-- Migration: 0028_reading_progress
-- Historico de leitura: progresso por serie + marcacao de capitulos lidos.

ALTER TABLE users ADD COLUMN IF NOT EXISTS history_enabled boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS reading_progress (
    user_id             uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    series_id           uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    last_chapter_id     uuid REFERENCES chapters(id) ON DELETE SET NULL,
    last_chapter_number numeric,
    last_page           int NOT NULL DEFAULT 1,
    page_count          int NOT NULL DEFAULT 0,
    finished_chapter    boolean NOT NULL DEFAULT false,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, series_id)
);

CREATE INDEX IF NOT EXISTS idx_reading_progress_user_updated
    ON reading_progress(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chapter_reads (
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chapter_id uuid NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    read_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, chapter_id)
);

CREATE INDEX IF NOT EXISTS idx_chapter_reads_user ON chapter_reads(user_id);
CREATE INDEX IF NOT EXISTS idx_chapter_reads_chapter ON chapter_reads(chapter_id);
