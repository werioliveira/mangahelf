package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type ReportsHandler struct {
	reportSvc *services.ReportService
	authSvc   *services.AuthService
}

func NewReportsHandler(reportSvc *services.ReportService, authSvc *services.AuthService) *ReportsHandler {
	return &ReportsHandler{reportSvc: reportSvc, authSvc: authSvc}
}

func (h *ReportsHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/reports", authz.Authenticated(), h.createReport)
	r.HandlePolicy(http.MethodGet, "/admin/reports", authz.Require(authz.ReportView, authz.GlobalScopeFn()), h.listReports)
	r.HandlePolicy(http.MethodGet, "/admin/reports/pending-count", authz.Require(authz.ReportView, authz.GlobalScopeFn()), h.pendingCount)
	r.HandlePolicy(http.MethodPost, "/admin/reports/{id}/resolve", authz.Require(authz.ReportHandle, authz.GlobalScopeFn()), h.resolveReport)
	r.HandlePolicy(http.MethodPost, "/admin/reports/{id}/dismiss", authz.Require(authz.ReportHandle, authz.GlobalScopeFn()), h.dismissReport)
}

func (h *ReportsHandler) userIDFromSession(r *http.Request) (string, bool) {
	if h.authSvc != nil {
		if uid, ok := h.authSvc.UserIDFromSession(r); ok {
			return uid, true
		}
	}
	p, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		return "", false
	}
	return p.UserID.String(), true
}

func (h *ReportsHandler) createReport(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var in services.CreateReportInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	report, err := h.reportSvc.CreateReport(r.Context(), userID, in)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrReportInvalidTarget):
			http.Error(w, err.Error(), http.StatusBadRequest)
		case errors.Is(err, services.ErrReportReasonRequired):
			http.Error(w, err.Error(), http.StatusBadRequest)
		case errors.Is(err, services.ErrReportTargetNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		case errors.Is(err, services.ErrReportOwnContent):
			http.Error(w, err.Error(), http.StatusForbidden)
		case errors.Is(err, services.ErrReportDuplicate):
			http.Error(w, err.Error(), http.StatusConflict)
		default:
			http.Error(w, "falha ao criar denuncia", http.StatusInternalServerError)
		}
		return
	}
	writeJSON(w, http.StatusCreated, report)
}

func (h *ReportsHandler) listReports(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	items, next, total, err := h.reportSvc.ListReports(r.Context(), status, cursor, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *ReportsHandler) pendingCount(w http.ResponseWriter, r *http.Request) {
	n, err := h.reportSvc.CountPendingReports(r.Context())
	if err != nil {
		http.Error(w, "falha ao contar denuncias", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"count": n})
}

func (h *ReportsHandler) resolveReport(w http.ResponseWriter, r *http.Request) {
	h.setStatus(w, r, true)
}

func (h *ReportsHandler) dismissReport(w http.ResponseWriter, r *http.Request) {
	h.setStatus(w, r, false)
}

func (h *ReportsHandler) setStatus(w http.ResponseWriter, r *http.Request, resolve bool) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "id invalido", http.StatusBadRequest)
		return
	}
	adminID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var report services.Report
	var err error
	if resolve {
		report, err = h.reportSvc.ResolveReport(r.Context(), id, adminID)
	} else {
		report, err = h.reportSvc.DismissReport(r.Context(), id, adminID)
	}
	if err != nil {
		switch {
		case errors.Is(err, services.ErrReportNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		case errors.Is(err, services.ErrReportAlreadyHandled):
			http.Error(w, err.Error(), http.StatusConflict)
		case errors.Is(err, services.ErrReportResolveOwn):
			http.Error(w, err.Error(), http.StatusForbidden)
		default:
			http.Error(w, "falha ao processar denuncia", http.StatusInternalServerError)
		}
		return
	}
	writeJSON(w, http.StatusOK, report)
}
