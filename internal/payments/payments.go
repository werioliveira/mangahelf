package payments

import (
	"context"
	"errors"
)

// ErrNotImplemented e retornado pelos drivers que ainda nao possuem integracao.
var ErrNotImplemented = errors.New("payments: driver nao implementado")

// Order e a representacao de um pedido VIP exposta aos provedores de pagamento.
type Order struct {
	ID          string
	UserID      string
	PlanID      string
	AmountCents int
	Currency    string
}

// Provider abstrai a integracao com um provedor de pagamento.
type Provider interface {
	Name() string
	CreateCheckout(ctx context.Context, order Order) (checkoutURL string, ref string, err error)
	VerifyWebhook(ctx context.Context, payload []byte, headers map[string]string) (err error)
}

// NoneProvider e o driver padrao: nao integra nenhum provedor real.
type NoneProvider struct{}

func (NoneProvider) Name() string { return "none" }

func (NoneProvider) CreateCheckout(ctx context.Context, order Order) (string, string, error) {
	return "", "", ErrNotImplemented
}

func (NoneProvider) VerifyWebhook(ctx context.Context, payload []byte, headers map[string]string) error {
	return ErrNotImplemented
}
