-- Migration: 0024_upload_item_progress (down)

DROP INDEX IF EXISTS idx_upload_items_heartbeat;
ALTER TABLE upload_items
    DROP COLUMN IF EXISTS pages_total,
    DROP COLUMN IF EXISTS pages_done,
    DROP COLUMN IF EXISTS heartbeat_at,
    DROP COLUMN IF EXISTS error_code;