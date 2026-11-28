CREATE TABLE upload_batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    series_id uuid NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id),
    status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading','processing','review','published','failed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE upload_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
    original_name text NOT NULL,
    item_type text NOT NULL CHECK (item_type IN ('archive','folder','image')),
    storage_key text,
    size_bytes bigint,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','uploading','processing','ready','failed')),
    error_message text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_upload_items_batch ON upload_items(batch_id);
CREATE INDEX idx_upload_batches_series ON upload_batches(series_id);
