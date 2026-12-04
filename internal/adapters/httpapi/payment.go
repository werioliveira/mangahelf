package httpapi

import (
	"io"
	"net/http"

	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type PaymentHandler struct {
	paymentSvc *services.PaymentService
}

func NewPaymentHandler(paymentSvc *services.PaymentService) *PaymentHandler {
	return &PaymentHandler{paymentSvc: paymentSvc}
}

func (h *PaymentHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/vip/orders", authz.Require(authz.VIPView, authz.GlobalScopeFn()), h.listOrders)
	r.HandlePolicy(http.MethodPost, "/webhooks/mercadopago", authz.Public(), h.mercadoPagoWebhook)
	r.HandlePolicy(http.MethodPost, "/webhooks/asaas", authz.Public(), h.asaasWebhook)
}

func (h *PaymentHandler) mercadoPagoWebhook(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	headers := map[string]string{}
	for k, v := range r.Header {
		if len(v) > 0 {
			headers[k] = v[0]
		}
	}
	if err := h.paymentSvc.ProcessWebhook(r.Context(), body, headers); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusOK)
}



func (h *PaymentHandler) asaasWebhook(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	headers := map[string]string{}
	for k, v := range r.Header {
		if len(v) > 0 {
			headers[k] = v[0]
		}
	}
	if err := h.paymentSvc.ProcessWebhook(r.Context(), body, headers); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *PaymentHandler) listOrders(w http.ResponseWriter, r *http.Request) {
	orders, err := h.paymentSvc.ListOrders(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, orders)
}
