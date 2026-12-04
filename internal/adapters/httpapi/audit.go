package httpapi

import (
	"net/http"
	"strconv"

	"github.com/mangashelf/mangashelf/internal/audit"
	"github.com/mangashelf/mangashelf/internal/authz"
)

type AuditHandler struct {
	auditSvc *audit.Service
}

func NewAuditHandler(auditSvc *audit.Service) *AuditHandler {
	return &AuditHandler{auditSvc: auditSvc}
}

func (h *AuditHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/audit", authz.Require(authz.AuditView, authz.GlobalScopeFn()), h.listAudit)
}

func (h *AuditHandler) listAudit(w http.ResponseWriter, r *http.Request) {
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit < 1 {
		limit = 1
	}
	if limit > 200 {
		limit = 200
	}
	entries, err := h.auditSvc.List(r.Context(), limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, entries)
}