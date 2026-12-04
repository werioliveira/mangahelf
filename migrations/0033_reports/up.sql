-- Migration: 0033_reports
-- Tabela de denúncias (reports) para moderação de comentários.
-- Usuários reportam comentários; administradores revisam.

CREATE TABLE reports (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type text NOT NULL DEFAULT 'comment' CHECK (target_type IN ('comment')),
    target_id   uuid NOT NULL,
    reason      text NOT NULL,
    status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by uuid REFERENCES users(id) ON DELETE SET NULL
);

-- Um usuário não pode denunciar o mesmo alvo mais de uma vez.
CREATE UNIQUE INDEX IF NOT EXISTS uq_reports_reporter_target
    ON reports (reporter_id, target_type, target_id);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON reports (reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports (target_type, target_id);