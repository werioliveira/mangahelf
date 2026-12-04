package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type WebhookHandler struct {
	webhookSvc *services.WebhookService
}

func NewWebhookHandler(webhookSvc *services.WebhookService) *WebhookHandler {
	return &WebhookHandler{webhookSvc: webhookSvc}
}

func (h *WebhookHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/admin/webhooks", authz.Require(authz.SettingsManage, authz.GlobalScopeFn()), h.createWebhook)
	r.HandlePolicy(http.MethodGet, "/admin/webhooks", authz.Require(authz.SettingsView, authz.GlobalScopeFn()), h.listWebhooks)
	r.HandlePolicy(http.MethodGet, "/admin/webhooks/{id}", authz.Require(authz.SettingsView, authz.GlobalScopeFn()), h.getWebhook)
	r.HandlePolicy(http.MethodPatch, "/admin/webhooks/{id}", authz.Require(authz.SettingsManage, authz.GlobalScopeFn()), h.updateWebhook)
	r.HandlePolicy(http.MethodDelete, "/admin/webhooks/{id}", authz.Require(authz.SettingsManage, authz.GlobalScopeFn()), h.deleteWebhook)
}

func (h *WebhookHandler) createWebhook(w http.ResponseWriter, r *http.Request) {
	var in services.CreateWebhookInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	wh, err := h.webhookSvc.Create(r.Context(), in)
	if err != nil {
		if errors.Is(err, services.ErrInvalidEvents) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, wh)
}

func (h *WebhookHandler) listWebhooks(w http.ResponseWriter, r *http.Request) {
	activeOnly := r.URL.Query().Get("active_only") == "true"
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))

	webhooks, total, err := h.webhookSvc.List(r.Context(), activeOnly, limit, offset)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": webhooks, "total": total, "limit": limit, "offset": offset})
}

func (h *WebhookHandler) getWebhook(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "webhook_id invalido", http.StatusBadRequest)
		return
	}
	wh, err := h.webhookSvc.Get(r.Context(), id)
	if err != nil {
		if errors.Is(err, services.ErrWebhookNotFound) {
			http.Error(w, "webhook nao encontrado", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, wh)
}

func (h *WebhookHandler) updateWebhook(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "webhook_id invalido", http.StatusBadRequest)
		return
	}
	var in services.UpdateWebhookInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	wh, err := h.webhookSvc.Update(r.Context(), id, in)
	if err != nil {
		if errors.Is(err, services.ErrWebhookNotFound) {
			http.Error(w, "webhook nao encontrado", http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrInvalidEvents) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, wh)
}

func (h *WebhookHandler) deleteWebhook(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "webhook_id invalido", http.StatusBadRequest)
		return
	}
	if err := h.webhookSvc.Delete(r.Context(), id); err != nil {
		if errors.Is(err, services.ErrWebhookNotFound) {
			http.Error(w, "webhook nao encontrado", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}