package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
)

type MercadoPagoProvider struct {
	AccessToken string
}

func (p MercadoPagoProvider) Name() string { return "mercadopago" }

func (p MercadoPagoProvider) accessToken() string {
	if p.AccessToken != "" {
		return p.AccessToken
	}
	return os.Getenv("MERCADOPAGO_ACCESS_TOKEN")
}

func (p MercadoPagoProvider) CreateCheckout(ctx context.Context, order Order) (string, string, error) {
	body := map[string]any{
		"items": []map[string]any{{
			"title":       "VIP",
			"quantity":    1,
			"unit_price":  float64(order.AmountCents) / 100.0,
			"currency_id": order.Currency,
		}},
		"external_reference": order.ID,
	}
	b, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.mercadopago.com/checkout/preferences", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+p.accessToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	var out struct {
		ID        string `json:"id"`
		InitPoint string `json:"init_point"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", "", err
	}
	if resp.StatusCode >= 300 {
		return "", "", fmt.Errorf("mercadopago: status %d", resp.StatusCode)
	}
	return out.InitPoint, out.ID, nil
}

func (p MercadoPagoProvider) VerifyWebhook(ctx context.Context, payload []byte, headers map[string]string) error {
	// minimal: parse notification, fetch payment, return status via no error if approved
	var notif struct {
		Type   string `json:"type"`
		Data   struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(payload, &notif); err != nil {
		return err
	}
	if notif.Type != "payment" || notif.Data.ID == "" {
		return nil
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.mercadopago.com/v1/payments/"+notif.Data.ID, nil)
	req.Header.Set("Authorization", "Bearer "+p.accessToken())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	var pay struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&pay); err != nil {
		return err
	}
	if pay.Status != "approved" {
		return fmt.Errorf("payment not approved: %s", pay.Status)
	}
	return nil
}
