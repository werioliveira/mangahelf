-- Extensao de configuracoes do CMS (grupos reading, vip, content, email, analytics, security).
-- Primeiro atualiza os CHECK constraints para aceitar o tipo 'number' e os novos grupos,
-- depois insere as settings (idempotente via ON CONFLICT DO NOTHING).
ALTER TABLE settings DROP CONSTRAINT IF EXISTS settings_type_check;
ALTER TABLE settings ADD CONSTRAINT settings_type_check CHECK (type IN ('string','boolean','color','json','number'));

ALTER TABLE settings DROP CONSTRAINT IF EXISTS settings_setting_group_check;
ALTER TABLE settings ADD CONSTRAINT settings_setting_group_check CHECK (setting_group IN ('site','search','ui','internal','reading','vip','content','email','analytics','security'));

INSERT INTO settings (key, value, type, setting_group) VALUES
    -- reading
    ('reading_direction', '"ltr"', 'string', 'reading'),
    ('reader_fit_mode', '"width"', 'string', 'reading'),
    ('preload_pages', '3', 'number', 'reading'),
    -- vip
    ('vip_trial_days', '7', 'number', 'vip'),
    ('vip_early_access_hours', '24', 'number', 'vip'),
    ('vip_max_devices', '2', 'number', 'vip'),
    -- content
    ('default_series_access', '"public"', 'string', 'content'),
    ('default_chapter_access', '"public"', 'string', 'content'),
    ('max_chapters_per_series', '1000', 'number', 'content'),
    -- analytics
    ('ga_measurement_id', '""', 'string', 'analytics'),
    ('plausible_domain', '""', 'string', 'analytics'),
    -- security
    ('password_min_length', '8', 'number', 'security'),
    ('mfa_required_for_staff', 'false', 'boolean', 'security'),
    -- cache/internal
    ('settings_cache_ttl_sec', '60', 'number', 'internal')
ON CONFLICT (key) DO NOTHING;
