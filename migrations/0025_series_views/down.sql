-- Migration: 0025_series_views (down)

DROP INDEX IF EXISTS idx_series_views_viewed;
DROP INDEX IF EXISTS idx_series_views_series_viewed;
DROP TABLE IF EXISTS series_views;
