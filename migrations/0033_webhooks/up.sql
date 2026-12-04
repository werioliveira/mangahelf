-- Migration: 0033_webhooks
-- Tabela de webhooks para notificações externas

CREATE TABLE webhooks (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    url             text NOT NULL,
    secret          text NOT NULL,
    events          text[] NOT NULL DEFAULT '{}',
    is_active       boolean NOT NULL DEFAULT true,
    failure_count   int NOT NULL DEFAULT 0,
    last_failure_at timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_webhooks_active ON webhooks(is_active) WHERE is_active = true;

-- Eventos suportados: 'chapter.published', 'series.created'
-- Secret é usado para assinar o payload (HMAC-SHA256) para verificação pelo receptor