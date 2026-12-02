-- Migration: 0025_user_favorites
-- Tabela de favoritos por usuario

CREATE TABLE user_favorites (
    user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    series_id  uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, series_id)
);
CREATE INDEX idx_user_favorites_user ON user_favorites(user_id);
CREATE INDEX idx_user_favorites_series ON user_favorites(series_id);
