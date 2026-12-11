DROP INDEX IF EXISTS user_sessions_token_hash_idx;

ALTER TABLE user_sessions
    DROP CONSTRAINT IF EXISTS user_sessions_client_type_check,
    DROP COLUMN IF EXISTS device_name,
    DROP COLUMN IF EXISTS token_hash,
    DROP COLUMN IF EXISTS client_type;
