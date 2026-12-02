-- Migration: 0028_reading_progress (down)

ALTER TABLE users DROP COLUMN IF EXISTS history_enabled;

DROP TABLE IF EXISTS chapter_reads;
DROP TABLE IF EXISTS reading_progress;
