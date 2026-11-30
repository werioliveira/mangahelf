DROP INDEX IF EXISTS idx_chapters_scheduled_at;
ALTER TABLE chapters DROP COLUMN IF EXISTS scheduled_at;