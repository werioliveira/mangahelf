-- down: recria colunas removidas e drop tabela setup_tokens
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS failed_login_attempts int NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until timestamptz;

DROP TABLE IF EXISTS setup_tokens;
