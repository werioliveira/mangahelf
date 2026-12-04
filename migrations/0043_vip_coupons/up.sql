-- Cupons VIP: voucher com metadados de desconto e limites de uso.
CREATE TABLE vip_coupons (
    code             text PRIMARY KEY,
    plan_id          uuid NOT NULL REFERENCES vip_plans(id) ON DELETE CASCADE,
    discount_percent int NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    max_uses         int NOT NULL DEFAULT 1,
    used_count       int NOT NULL DEFAULT 0,
    expires_at       timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_vip_coupons_plan ON vip_coupons(plan_id);