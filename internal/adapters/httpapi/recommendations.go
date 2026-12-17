package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type RecommendationsHandler struct {
	recSvc   *services.RecommendationService
	authSvc  *services.AuthService
	mediaSvc *services.MediaService
}

func NewRecommendationsHandler(recSvc *services.RecommendationService, authSvc *services.AuthService, mediaSvc *services.MediaService) *RecommendationsHandler {
	return &RecommendationsHandler{recSvc: recSvc, authSvc: authSvc, mediaSvc: mediaSvc}
}

func (h *RecommendationsHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/me/recommendations", authz.Authenticated(), h.getRecommendationsForUser)
	r.HandlePolicy(http.MethodGet, "/recommendations", authz.Public(), h.getSimilarSeries)
}

func (h *RecommendationsHandler) userIDFromSession(r *http.Request) (string, bool) {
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

type RecommendedSeriesResponse struct {
	ID              string  `json:"id"`
	Title           string  `json:"title"`
	Slug            string  `json:"slug"`
	Synopsis        string  `json:"synopsis"`
	Type            string  `json:"type"`
	Status          string  `json:"status"`
	Demography      string  `json:"demography"`
	OriginalLanguage string `json:"originalLanguage"`
	ReleaseYear     *int    `json:"releaseYear,omitempty"`
	Access          string  `json:"access"`
	PublicationStatus string `json:"publicationStatus"`
	PublishedAt     string  `json:"publishedAt,omitempty"`
	PublicAt        string  `json:"publicAt,omitempty"`
	CoverURL        string  `json:"coverUrl,omitempty"`
	GroupID         string  `json:"groupId,omitempty"`
	ChapterCount    int     `json:"chapterCount"`
	RatingAvg       float64 `json:"ratingAvg,omitempty"`
	RatingCount     int     `json:"ratingCount,omitempty"`
	CreatedAt       string  `json:"createdAt"`
	UpdatedAt       string  `json:"updatedAt"`
	Reason          string  `json:"reason"`
	Score           int     `json:"score"`
	Tags            []ContentTagResponse `json:"tags,omitempty"`
}

type ContentTagResponse struct {
	ID          string `json:"id"`
	Slug        string `json:"slug"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Category    string `json:"category"`
	Color       string `json:"color"`
	CreatedAt   string `json:"createdAt"`
	UpdatedAt   string `json:"updatedAt"`
}

type RecommendationsResponse struct {
	Items      []RecommendedSeriesResponse `json:"items"`
	NextCursor string                      `json:"nextCursor"`
}

func (h *RecommendationsHandler) getRecommendationsForUser(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))

	includeAdult := false
	if c, err := r.Cookie("include_adult"); err == nil && c.Value == "true" {
		includeAdult = true
	}

	recs, nextCursor, err := h.recSvc.GetRecommendationsForUser(r.Context(), userID, cursor, limit, includeAdult)
	if err != nil {
		if err == services.ErrRecommendationUserNotFound {
			http.Error(w, "user not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get recommendations", http.StatusInternalServerError)
		return
	}

	items := make([]RecommendedSeriesResponse, 0, len(recs))
	for _, rec := range recs {
		coverURL := ""
		if rec.CoverStorageKey != "" && h.mediaSvc != nil {
			coverURL = h.mediaSvc.GetCoverURL(r.Context(), rec.CoverStorageKey)
		}
		tags := make([]ContentTagResponse, 0, len(rec.Tags))
		for _, t := range rec.Tags {
			tags = append(tags, ContentTagResponse{
				ID:          t.ID,
				Slug:        t.Slug,
				Label:       t.Label,
				Description: t.Description,
				Category:    t.Category,
				Color:       t.Color,
				CreatedAt:   rec.CreatedAt,
				UpdatedAt:   rec.UpdatedAt,
			})
		}
		items = append(items, RecommendedSeriesResponse{
			ID:                rec.ID,
			Title:             rec.Title,
			Slug:              rec.Slug,
			Synopsis:          rec.Synopsis,
			Type:              rec.Type,
			Status:            rec.Status,
			Demography:        rec.Demography,
			OriginalLanguage:  rec.OriginalLanguage,
			ReleaseYear:       rec.ReleaseYear,
			Access:            rec.Access,
			PublicationStatus: rec.PublicationStatus,
			PublishedAt:       rec.PublishedAt,
			PublicAt:          rec.PublicAt,
			CoverURL:          coverURL,
			GroupID:           rec.GroupID,
			ChapterCount:      rec.ChapterCount,
			RatingAvg:         rec.RatingAvg,
			RatingCount:       rec.RatingCount,
			CreatedAt:         rec.CreatedAt,
			UpdatedAt:         rec.UpdatedAt,
			Reason:            rec.Reason,
			Score:             rec.Score,
			Tags:              tags,
		})
	}

	writeJSON(w, http.StatusOK, RecommendationsResponse{Items: items, NextCursor: nextCursor})
}

func (h *RecommendationsHandler) getSimilarSeries(w http.ResponseWriter, r *http.Request) {
	seriesID := r.URL.Query().Get("series_id")
	if seriesID == "" {
		http.Error(w, "series_id is required", http.StatusBadRequest)
		return
	}

	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))

	includeAdult := false
	if c, err := r.Cookie("include_adult"); err == nil && c.Value == "true" {
		includeAdult = true
	}

	recs, nextCursor, err := h.recSvc.GetSimilarSeries(r.Context(), seriesID, cursor, limit, includeAdult)
	if err != nil {
		if err == services.ErrRecommendationSeriesNotFound {
			http.Error(w, "series not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to get similar series", http.StatusInternalServerError)
		return
	}

	items := make([]RecommendedSeriesResponse, 0, len(recs))
	for _, rec := range recs {
		coverURL := ""
		if rec.CoverStorageKey != "" && h.mediaSvc != nil {
			coverURL = h.mediaSvc.GetCoverURL(r.Context(), rec.CoverStorageKey)
		}
		tags := make([]ContentTagResponse, 0, len(rec.Tags))
		for _, t := range rec.Tags {
			tags = append(tags, ContentTagResponse{
				ID:          t.ID,
				Slug:        t.Slug,
				Label:       t.Label,
				Description: t.Description,
				Category:    t.Category,
				Color:       t.Color,
				CreatedAt:   rec.CreatedAt,
				UpdatedAt:   rec.UpdatedAt,
			})
		}
		items = append(items, RecommendedSeriesResponse{
			ID:                rec.ID,
			Title:             rec.Title,
			Slug:              rec.Slug,
			Synopsis:          rec.Synopsis,
			Type:              rec.Type,
			Status:            rec.Status,
			Demography:        rec.Demography,
			OriginalLanguage:  rec.OriginalLanguage,
			ReleaseYear:       rec.ReleaseYear,
			Access:            rec.Access,
			PublicationStatus: rec.PublicationStatus,
			PublishedAt:       rec.PublishedAt,
			PublicAt:          rec.PublicAt,
			CoverURL:          coverURL,
			GroupID:           rec.GroupID,
			ChapterCount:      rec.ChapterCount,
			RatingAvg:         rec.RatingAvg,
			RatingCount:       rec.RatingCount,
			CreatedAt:         rec.CreatedAt,
			UpdatedAt:         rec.UpdatedAt,
			Reason:            rec.Reason,
			Score:             rec.Score,
			Tags:              tags,
		})
	}

	writeJSON(w, http.StatusOK, RecommendationsResponse{Items: items, NextCursor: nextCursor})
}

var _ = json.Marshal
var _ = strconv.Atoi