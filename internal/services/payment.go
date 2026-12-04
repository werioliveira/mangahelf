package services

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mangashelf/mangashelf/internal/payments"
)

// VipOrder representa um pedido de pagamento VIP.
type VipOrder struct {
	ID          string `json:"id"`
	UserID      string `json:"user_id"`
	UserEmail   string `json:"user_email"`
	PlanID      string `json:"plan_id"`
	PlanName    string `json:"plan_name"`
	AmountCents int    `json:"amount_cents"`
	Currency    string `json:"currency"`
	Status      string `json:"status"`
	Provider    string `json:"provider"`
	ProviderRef string `json:"provider_ref,omitempty"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

// CreateOrderInput e a entrada para criacao de um pedido VIP.
type CreateOrderInput struct {
	UserID      string `json:"user_id"`
	PlanID      string `json:"plan_id"`
	AmountCents int    `json:"amount_cents"`
	Currency    string `json:"currency,omitempty"`
}

// PaymentService orquestra pedidos VIP e a integracao com o provedor de pagamento.
type PaymentService struct {
	db       *sql.DB
	provider payments.Provider
}

func NewPaymentService(db *sql.DB, provider payments.Provider) *PaymentService {
	if provider == nil {
		provider = payments.NoneProvider{}
	}
	return &PaymentService{db: db, provider: provider}
}

// CreateOrder cria um pedido pendente e tenta iniciar o checkout no provedor.
// Quando o provedor e "none", nenhum VIP e concedido e o pedido fica pendente.
func (s *PaymentService) CreateOrder(ctx context.Context, in CreateOrderInput) (VipOrder, string, error) {
	if in.UserID == "" {
		return VipOrder{}, "", errors.New("user_id e obrigatorio")
	}
	if in.PlanID == "" {
		return VipOrder{}, "", errors.New("plan_id e obrigatorio")
	}
	currency := in.Currency
	if currency == "" {
		currency = "USD"
	}

	var id string
	err := s.db.QueryRowContext(ctx,
		`INSERT INTO vip_orders (user_id, plan_id, amount_cents, currency, status, provider)
		 VALUES ($1, $2, $3, $4, 'pending', $5) RETURNING id`,
		in.UserID, in.PlanID, in.AmountCents, currency, s.provider.Name(),
	).Scan(&id)
	if err != nil {
		return VipOrder{}, "", err
	}

	checkoutURL, ref, cerr := s.provider.CreateCheckout(ctx, payments.Order{
		ID:          id,
		UserID:      in.UserID,
		PlanID:      in.PlanID,
		AmountCents: in.AmountCents,
		Currency:    currency,
	})
	if cerr != nil {
		// Provedor nao implementado (ex.: none): mantem o pedido pendente, sem conceder VIP.
		order, gerr := s.GetOrder(ctx, id)
		if gerr != nil {
			return VipOrder{}, "", gerr
		}
		return order, "", cerr
	}

	_, _ = s.db.ExecContext(ctx,
		`UPDATE vip_orders SET provider_ref=$1, updated_at=now() WHERE id=$2`, ref, id)

	order, gerr := s.GetOrder(ctx, id)
	if gerr != nil {
		return VipOrder{}, "", gerr
	}
	return order, checkoutURL, nil
}

// GetOrder busca um pedido pelo id.
func (s *PaymentService) GetOrder(ctx context.Context, id string) (VipOrder, error) {
	var o VipOrder
	var providerRef sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT o.id, o.user_id, u.email, o.plan_id, vp.name, o.amount_cents, o.currency,
		        o.status, o.provider, o.provider_ref, o.created_at, o.updated_at
		 FROM vip_orders o
		 JOIN users u ON u.id = o.user_id
		 JOIN vip_plans vp ON vp.id = o.plan_id
		 WHERE o.id=$1`, id,
	).Scan(&o.ID, &o.UserID, &o.UserEmail, &o.PlanID, &o.PlanName, &o.AmountCents, &o.Currency,
		&o.Status, &o.Provider, &providerRef, &o.CreatedAt, &o.UpdatedAt)
	if err == sql.ErrNoRows {
		return VipOrder{}, errors.New("pedido nao encontrado")
	}
	if err != nil {
		return VipOrder{}, err
	}
	if providerRef.Valid {
		o.ProviderRef = providerRef.String
	}
	return o, nil
}

// ProcessWebhook processes a provider webhook payload.
func (s *PaymentService) ProcessWebhook(ctx context.Context, payload []byte, headers map[string]string) error {
	return s.provider.VerifyWebhook(ctx, payload, headers)
}

func (s *PaymentService) ListOrders(ctx context.Context) ([]VipOrder, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT o.id, o.user_id, u.email, o.plan_id, vp.name, o.amount_cents, o.currency,
		        o.status, o.provider, o.provider_ref, o.created_at, o.updated_at
		 FROM vip_orders o
		 JOIN users u ON u.id = o.user_id
		 JOIN vip_plans vp ON vp.id = o.plan_id
		 ORDER BY o.created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []VipOrder
	for rows.Next() {
		var o VipOrder
		var providerRef sql.NullString
		if err := rows.Scan(&o.ID, &o.UserID, &o.UserEmail, &o.PlanID, &o.PlanName, &o.AmountCents, &o.Currency,
			&o.Status, &o.Provider, &providerRef, &o.CreatedAt, &o.UpdatedAt); err != nil {
			return nil, err
		}
		if providerRef.Valid {
			o.ProviderRef = providerRef.String
		}
		out = append(out, o)
	}
	return out, rows.Err()
}
