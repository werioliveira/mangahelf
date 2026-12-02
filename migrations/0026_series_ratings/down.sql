-- Migration: 0026_series_ratings (down)

ALTER TABLE series DROP COLUMN IF EXISTS rating_avg;
ALTER TABLE series DROP COLUMN IF EXISTS rating_count;
DROP TABLE IF EXISTS series_ratings;
