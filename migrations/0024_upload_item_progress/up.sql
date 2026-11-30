-- Migration: 0024_upload_item_progress
-- Progresso por pagina, heartbeat e codigo de erro estavel em upload_items.
-- O worker atualiza pages_total/pages_done/heartbeat_at durante o ProcessItem;
-- o snapshot do SSE (GET /admin/batches/{id}/events) le estes campos.

ALTER TABLE upload_items
    ADD COLUMN IF NOT EXISTS pages_total integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS pages_done integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz,
    ADD COLUMN IF NOT EXISTS error_code text;

-- Indice para deteccao de itens presos (queued/processing sem heartbeat recente).
CREATE INDEX IF NOT EXISTS idx_upload_items_heartbeat ON upload_items(batch_id, status, heartbeat_at);