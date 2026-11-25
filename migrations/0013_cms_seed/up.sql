-- Seed de configurações do CMS (grupos site, search, ui, internal).
-- Usa ON CONFLICT DO NOTHING para ser idempotente em reexecuções.
INSERT INTO settings (key, value, type, setting_group) VALUES
    -- site
    ('app_name', '"MangaShelf"', 'string', 'site'),
    ('site_title', '"MangaShelf"', 'string', 'site'),
    ('site_description', '"A melhor plataforma de mangás em português"', 'string', 'site'),
    ('maintenance_mode', 'false', 'boolean', 'site'),
    ('registration_enabled', 'true', 'boolean', 'site'),
    -- search
    ('search_engine', '"postgres"', 'string', 'search'),
    ('search_provider', '"postgres"', 'string', 'search'),
    -- ui
    ('ui_primary_color', '"#3b82f6"', 'color', 'ui'),
    ('ui_secondary_color', '"#1e293b"', 'color', 'ui'),
    ('ui_accent_color', '"#f59e0b"', 'color', 'ui'),
    ('ui_theme', '"light"', 'string', 'ui'),
    -- internal
    ('session_ttl_min', '"120"', 'string', 'internal'),
    ('max_upload_size_mb', '"50"', 'string', 'internal'),
    ('image_pipeline', '"imgproxy"', 'string', 'internal')
ON CONFLICT (key) DO NOTHING;
