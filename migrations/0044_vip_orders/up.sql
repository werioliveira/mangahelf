-- Pedidos VIP: scaffolding de pagamentos (sem provedor real).
CREATE TABLE vip_orders (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id      uuid NOT NULL REFERENCES vip_plans(id) ON DELETE CASCADE,
    amount_cents int NOT NULL DEFAULT 0,
    currency     text NOT NULL DEFAULT 'USD',
    status       text NOT NULL DEFAULT 'pending',
    provider     text NOT NULL DEFAULT 'none',
    provider_ref text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_vip_orders_user ON vip_orders(user_id);
CREATE INDEX idx_vip_orders_status ON vip_orders(status);