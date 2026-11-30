-- Migration: 0022_upload_progress
-- Adiciona controle de bytes enviados a upload_items para progresso real (local + SSE).

ALTER TABLE upload_items
    ADD COLUMN IF NOT EXISTS uploaded_bytes bigint NOT NULL DEFAULT 0;

-- Indice auxiliar para consultas de progresso por lote.
CREATE INDEX IF NOT EXISTS idx_upload_items_uploaded_bytes ON upload_items(batch_id, uploaded_bytes);
