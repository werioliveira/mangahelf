-- Migration: 0029_chapter_number_numeric (down)
-- Reverte a migracao zero-downtime.

DROP INDEX IF EXISTS idx_chapters_series_number_numeric;
ALTER TABLE chapters DROP COLUMN IF EXISTS number_numeric;