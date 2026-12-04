package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"
)

type AsaasProvider struct {
	APIKey string
}

func (p AsaasProvider) Name() string { return "asaas" }

func (p AsaasProvider) apiKey() string {
	if p.APIKey != "" {
		return p.APIKey
	}
	return os.Getenv("ASAAS_API_KEY")
}

func (p AsaasProvider) CreateCheckout(ctx context.Context, order Order) (string, string, error) {
	value := float64(order.AmountCents) / 100.0
	dueDate := time.Now().UTC().AddDate(0, 0, 3).Format("2006-01-02")
	body := map[string]any{
		"billingType":       "UNDEFINED",
		"value":             value,
		"dueDate":           dueDate,
		"externalReference": order.ID,
	}
	b, _ := json.Marshal(body)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.asaas.com/v3/payments", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("access_token", p.apiKey())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	var out struct {
		ID         string `json:"id"`
		InvoiceURL string `json:"invoiceUrl"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", "", err
	}
	if resp.StatusCode >= 300 {
		return "", "", fmt.Errorf("asaas: status %d", resp.StatusCode)
	}
	return out.InvoiceURL, out.ID, nil
}

func (p AsaasProvider) VerifyWebhook(ctx context.Context, payload []byte, headers map[string]string) error {
	var notif struct {
		Payment struct {
			ID string `json:"id"`
		} `json:"payment"`
	}
	if err := json.Unmarshal(payload, &notif); err != nil {
		return err
	}
	id := notif.Payment.ID
	if id == "" {
		var alt struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(payload, &alt)
		id = alt.ID
	}
	if id == "" {
		return nil
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.asaas.com/v3/payments/"+id, nil)
	req.Header.Set("access_token", p.apiKey())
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
	if pay.Status != "RECEIVED" && pay.Status != "CONFIRMED" {
		return fmt.Errorf("payment not approved: %s", pay.Status)
	}
	return nil
}
