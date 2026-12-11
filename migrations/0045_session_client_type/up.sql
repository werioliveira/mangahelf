-- Sessões mobile: tipo de cliente, hash do token Bearer opaco e nome do dispositivo.
ALTER TABLE user_sessions
    ADD COLUMN client_type TEXT NOT NULL DEFAULT 'web',
    ADD COLUMN token_hash BYTEA,
    ADD COLUMN device_name TEXT;

ALTER TABLE user_sessions
    ADD CONSTRAINT user_sessions_client_type_check
    CHECK (client_type IN ('web', 'mobile'));

CREATE UNIQUE INDEX user_sessions_token_hash_idx
    ON user_sessions (token_hash)
    WHERE token_hash IS NOT NULL;
