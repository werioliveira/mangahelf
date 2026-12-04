-- Migration: 0031_series_follows
-- Tabela de series seguidas pelo usuario com suporte a notificacoes

CREATE TABLE series_follows (
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    series_id  uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    followed_at timestamptz NOT NULL DEFAULT now(),
    notified_until timestamptz NOT NULL DEFAULT now(),
    last_notified_chapter_number numeric NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, series_id)
);

CREATE INDEX idx_series_follows_user ON series_follows(user_id);
CREATE INDEX idx_series_follows_series ON series_follows(series_id);
CREATE INDEX idx_series_follows_notify ON series_follows(user_id, notified_until, last_notified_chapter_number);