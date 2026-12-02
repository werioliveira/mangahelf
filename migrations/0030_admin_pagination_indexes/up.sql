-- Migration 0030: indexes for admin pagination
CREATE INDEX IF NOT EXISTS idx_series_created_id ON series(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chapters_created_id ON chapters(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chapters_series_created ON chapters(series_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_chapters_state_created ON chapters(state, created_at DESC, id DESC);
