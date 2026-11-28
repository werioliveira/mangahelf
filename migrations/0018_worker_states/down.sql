-- Migration: 0018_worker_states (down)

ALTER TABLE upload_items DROP COLUMN IF EXISTS chapter_id;
DROP INDEX IF EXISTS idx_upload_items_chapter;
ALTER TABLE chapters DROP CONSTRAINT IF EXISTS chapters_state_check;
ALTER TABLE chapters ADD CONSTRAINT chapters_state_check
    CHECK (state IN ('draft','processing','published','removed'));
