-- Migration: 0022_upload_progress (down)

DROP INDEX IF EXISTS idx_upload_items_uploaded_bytes;
ALTER TABLE upload_items
    DROP COLUMN IF EXISTS uploaded_bytes;
