package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type RatingHandler struct {
	ratingSvc *services.RatingService
	seriesSvc *services.SeriesService
	authSvc   *services.AuthService
}

func NewRatingHandler(ratingSvc *services.RatingService, seriesSvc *services.SeriesService, authSvc *services.AuthService) *RatingHandler {
	return &RatingHandler{ratingSvc: ratingSvc, seriesSvc: seriesSvc, authSvc: authSvc}
}

func (h *RatingHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/series/{id}/rating", authz.Authenticated(), h.rateSeries)
	r.HandlePolicy(http.MethodGet, "/series/{id}/rating", authz.Public(), h.getSeriesRating)
}

type rateSeriesRequest struct {
	Rating int `json:"rating"`
}

type ratingResponse struct {
	RatingAvg   float64 `json:"rating_avg"`
	RatingCount int     `json:"rating_count"`
	UserRating  *int    `json:"user_rating,omitempty"`
}

func (h *RatingHandler) userIDFromSession(r *http.Request) (string, bool) {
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

func (h *RatingHandler) rateSeries(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	seriesID := chi.URLParam(r, "id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	var in rateSeriesRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.Rating < 1 || in.Rating > 5 {
		http.Error(w, "rating deve estar entre 1 e 5", http.StatusBadRequest)
		return
	}
	if err := h.ratingSvc.Rate(r.Context(), userID, seriesID, in.Rating); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *RatingHandler) getSeriesRating(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	avg, count, err := h.ratingSvc.GetAggregate(r.Context(), seriesID)
	if err != nil {
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	resp := ratingResponse{RatingAvg: avg, RatingCount: count}
	if userID, ok := h.userIDFromSession(r); ok {
		if ur, err := h.ratingSvc.GetRating(r.Context(), userID, seriesID); err == nil {
			resp.UserRating = ur
		}
	}
	writeJSON(w, http.StatusOK, resp)
}
