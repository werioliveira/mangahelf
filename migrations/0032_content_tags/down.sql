-- Migration: 0032_content_tags (down)

DROP INDEX IF EXISTS idx_series_tags_tag;
DROP INDEX IF EXISTS idx_series_tags_series;
DROP INDEX IF EXISTS idx_content_tags_slug;
DROP INDEX IF EXISTS idx_content_tags_category;
DROP TABLE IF EXISTS series_tags CASCADE;
DROP TABLE IF EXISTS content_tags CASCADE;