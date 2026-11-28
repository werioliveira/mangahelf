-- Migration: 0015_auth_hardening
-- ADR-03: remover locked_until e failed_login_attempts de users (substituído por limiter de taxa)
-- ADR-10: criar tabela setup_tokens para fluxo /setup
-- ADR-14: remover admin user seed da migration 0001 (feito aqui para novas instalacoes)

-- Remover estado de falha de usuarios (ADR-03)
ALTER TABLE users
    DROP COLUMN IF EXISTS locked_until,
    DROP COLUMN IF EXISTS failed_login_attempts;

-- Tabela de tokens de setup para primeiro owner (ADR-10)
CREATE TABLE setup_tokens (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash  bytea NOT NULL UNIQUE,
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX setup_tokens_expires_idx ON setup_tokens (expires_at);
