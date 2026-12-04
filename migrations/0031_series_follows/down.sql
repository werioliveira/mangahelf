-- Migration: 0031_series_follows (down)

DROP INDEX IF EXISTS idx_series_follows_notify;
DROP INDEX IF EXISTS idx_series_follows_series;
DROP INDEX IF EXISTS idx_series_follows_user;
DROP TABLE IF EXISTS series_follows CASCADE;