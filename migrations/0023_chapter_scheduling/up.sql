ALTER TABLE chapters ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_chapters_scheduled_at ON chapters (scheduled_at) WHERE scheduled_at IS NOT NULL;