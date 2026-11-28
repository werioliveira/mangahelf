package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

// ChaptersHandler expõe os endpoints de revisão/ordenação de capítulos (Etapa 7).
type ChaptersHandler struct {
	svc *services.ChapterOrderService
}

func NewChaptersHandler(svc *services.ChapterOrderService) *ChaptersHandler {
	return &ChaptersHandler{svc: svc}
}

func (h *ChaptersHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/series/{id}/chapters", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.listSeriesChapters)
	r.HandlePolicy(http.MethodPut, "/admin/chapters/{id}/pages/order", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.reorderPages)
	r.HandlePolicy(http.MethodPost, "/admin/chapters/renumber", authz.Require(authz.MediaManage, authz.GlobalScopeFn()), h.renumber)
}

func (h *ChaptersHandler) listSeriesChapters(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	list, err := h.svc.ListForSeries(r.Context(), seriesID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *ChaptersHandler) reorderPages(w http.ResponseWriter, r *http.Request) {
	chapterID := chi.URLParam(r, "id")
	if chapterID == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}
	var in struct {
		Order   []services.PageOrder `json:"order"`
		Version string               `json:"version"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	newVersion, err := h.svc.ReorderPages(r.Context(), chapterID, in.Order, in.Version)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrVersionConflict):
			http.Error(w, err.Error(), http.StatusConflict)
		case errors.Is(err, services.ErrChapterNotFound):
			http.Error(w, err.Error(), http.StatusNotFound)
		default:
			http.Error(w, err.Error(), http.StatusBadRequest)
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"version": newVersion})
}

func (h *ChaptersHandler) renumber(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SeriesID string  `json:"series_id"`
		From     float64 `json:"from"`
		To       float64 `json:"to"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if err := h.svc.Renumber(r.Context(), in.SeriesID, in.From, in.To); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}