package httpapi

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type RSSHandler struct {
	rssSvc *services.RSSService
}

func NewRSSHandler(rssSvc *services.RSSService) *RSSHandler {
	return &RSSHandler{rssSvc: rssSvc}
}

func (h *RSSHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/rss/series/{series_id}.xml", authz.Public(), h.seriesFeed)
	r.HandlePolicy(http.MethodGet, "/rss/all.xml", authz.Public(), h.allFeed)
}

func (h *RSSHandler) seriesFeed(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "series_id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}

	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		// ignore parse error, use default
	}

	xmlBytes, err := h.rssSvc.GenerateSeriesFeed(r.Context(), seriesID, limit)
	if err != nil {
		if err.Error() == "serie nao encontrada" {
			http.Error(w, "serie nao encontrada", http.StatusNotFound)
			return
		}
		http.Error(w, "erro ao gerar feed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(xmlBytes)
}

func (h *RSSHandler) allFeed(w http.ResponseWriter, r *http.Request) {
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		// ignore parse error, use default
	}

	xmlBytes, err := h.rssSvc.GenerateAllFeed(r.Context(), limit)
	if err != nil {
		http.Error(w, "erro ao gerar feed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(xmlBytes)
}