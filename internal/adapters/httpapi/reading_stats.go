package httpapi

import (
	"errors"
	"net/http"

	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type ReadingStatsHandler struct {
	statsSvc *services.ReadingStatsService
	authSvc  *services.AuthService
	mediaSvc *services.MediaService
}

func NewReadingStatsHandler(statsSvc *services.ReadingStatsService, authSvc *services.AuthService, mediaSvc *services.MediaService) *ReadingStatsHandler {
	return &ReadingStatsHandler{statsSvc: statsSvc, authSvc: authSvc, mediaSvc: mediaSvc}
}

func (h *ReadingStatsHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/me/reading-stats", authz.Authenticated(), h.getStats)
}

func (h *ReadingStatsHandler) userIDFromSession(r *http.Request) (string, bool) {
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

type readingStatsResponse struct {
	ChaptersRead    int                   `json:"chaptersRead"`
	SeriesCompleted int                   `json:"seriesCompleted"`
	MinutesRead     int                   `json:"minutesRead"`
	FavoriteSeries  *favoriteSeriesResponse `json:"favoriteSeries,omitempty"`
}

type favoriteSeriesResponse struct {
	ID             string `json:"id"`
	Title          string `json:"title"`
	Slug           string `json:"slug"`
	CoverStorageKey string `json:"coverStorageKey"`
	CoverURL       string `json:"coverUrl"`
	Rating         int    `json:"rating"`
	RatingAvg      float64 `json:"ratingAvg"`
}

func (h *ReadingStatsHandler) getStats(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	stats, err := h.statsSvc.GetStats(r.Context(), userID)
	if err != nil {
		if errors.Is(err, services.ErrReadingStatsUserNotFound) {
			http.Error(w, "user not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to compute reading stats", http.StatusInternalServerError)
		return
	}

	resp := readingStatsResponse{
		ChaptersRead:    stats.ChaptersRead,
		SeriesCompleted: stats.SeriesCompleted,
		MinutesRead:     stats.MinutesRead,
	}
	if stats.FavoriteSeries != nil {
		coverURL := ""
		if stats.FavoriteSeries.CoverStorageKey != "" && h.mediaSvc != nil {
			coverURL = h.mediaSvc.GetCoverURL(r.Context(), stats.FavoriteSeries.CoverStorageKey)
		}
		resp.FavoriteSeries = &favoriteSeriesResponse{
			ID:              stats.FavoriteSeries.ID,
			Title:           stats.FavoriteSeries.Title,
			Slug:            stats.FavoriteSeries.Slug,
			CoverStorageKey: stats.FavoriteSeries.CoverStorageKey,
			CoverURL:        coverURL,
			Rating:          stats.FavoriteSeries.Rating,
			RatingAvg:       stats.FavoriteSeries.RatingAvg,
		}
	}
	writeJSON(w, http.StatusOK, resp)
}

var _ = errors.New
