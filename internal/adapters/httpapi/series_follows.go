package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type SeriesFollowsHandler struct {
	followSvc *services.FollowService
	authSvc   *services.AuthService
	mediaSvc  *services.MediaService
}

func NewSeriesFollowsHandler(followSvc *services.FollowService, authSvc *services.AuthService, mediaSvc *services.MediaService) *SeriesFollowsHandler {
	return &SeriesFollowsHandler{followSvc: followSvc, authSvc: authSvc, mediaSvc: mediaSvc}
}

func (h *SeriesFollowsHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/me/follows/{series_id}", authz.Authenticated(), h.follow)
	r.HandlePolicy(http.MethodDelete, "/me/follows/{series_id}", authz.Authenticated(), h.unfollow)
	r.HandlePolicy(http.MethodGet, "/me/follows", authz.Authenticated(), h.listFollows)
	r.HandlePolicy(http.MethodGet, "/me/notifications", authz.Authenticated(), h.getNotifications)
	r.HandlePolicy(http.MethodPatch, "/me/notifications", authz.Authenticated(), h.markNotificationRead)
	r.HandlePolicy(http.MethodPost, "/me/notifications/read-all", authz.Authenticated(), h.markAllNotificationsRead)
}

func (h *SeriesFollowsHandler) userIDFromSession(r *http.Request) (string, bool) {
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

func (h *SeriesFollowsHandler) follow(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	seriesID := chi.URLParam(r, "series_id")
	if seriesID == "" {
		http.Error(w, "invalid series_id", http.StatusBadRequest)
		return
	}
	if err := h.followSvc.Follow(r.Context(), userID, seriesID); err != nil {
		if errors.Is(err, services.ErrFollowUserNotFound) || errors.Is(err, services.ErrFollowSeriesNotFound) {
			http.Error(w, "series or user not found", http.StatusNotFound)
			return
		}
		http.Error(w, "failed to follow series", http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *SeriesFollowsHandler) unfollow(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	seriesID := chi.URLParam(r, "series_id")
	if seriesID == "" {
		http.Error(w, "invalid series_id", http.StatusBadRequest)
		return
	}
	if err := h.followSvc.Unfollow(r.Context(), userID, seriesID); err != nil {
		http.Error(w, "failed to unfollow series", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type FollowListResponse struct {
	Items      []FollowItem `json:"items"`
	NextCursor string       `json:"nextCursor"`
}

type FollowItem struct {
	ID               string  `json:"id"`
	SeriesID         string  `json:"seriesId"`
	Title            string  `json:"title"`
	Slug             string  `json:"slug"`
	CoverStorageKey  string  `json:"coverStorageKey"`
	CoverURL         string  `json:"coverUrl"`
	FollowedAt       string  `json:"followedAt"`
	LastNotifiedChap float64 `json:"lastNotifiedChapterNumber"`
}

func (h *SeriesFollowsHandler) listFollows(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	cursor := r.URL.Query().Get("cursor")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	follows, nextCursor, err := h.followSvc.ListFollows(r.Context(), userID, cursor, limit)
	if err != nil {
		http.Error(w, "failed to list followed series", http.StatusInternalServerError)
		return
	}
	items := make([]FollowItem, 0, len(follows))
	for _, f := range follows {
		coverURL := ""
		if f.CoverStorageKey != "" && h.mediaSvc != nil {
			coverURL = h.mediaSvc.GetCoverURL(r.Context(), f.CoverStorageKey)
		}
		items = append(items, FollowItem{
			ID:               f.SeriesID,
			SeriesID:         f.SeriesID,
			Title:            f.SeriesTitle,
			Slug:             f.SeriesSlug,
			CoverStorageKey:  f.CoverStorageKey,
			CoverURL:         coverURL,
			FollowedAt:       f.FollowedAt.Format("2006-01-02T15:04:05Z07:00"),
			LastNotifiedChap: f.LastNotifiedChapterNumber,
		})
	}
	writeJSON(w, http.StatusOK, FollowListResponse{Items: items, NextCursor: nextCursor})
}

type NotificationItem struct {
	ID            string  `json:"id"`
	Title         string  `json:"title"`
	Message       string  `json:"message"`
	Cover         string  `json:"cover,omitempty"`
	MangaID       string  `json:"mangaId"`
	Read          bool    `json:"read"`
	ChapterNumber float64 `json:"chapterNumber"`
	ChapterTitle  string  `json:"chapterTitle"`
	SeriesID      string  `json:"seriesId"`
	SeriesTitle   string  `json:"seriesTitle"`
	SeriesSlug    string  `json:"seriesSlug"`
	CreatedAt     string  `json:"createdAt"`
}

func (h *SeriesFollowsHandler) getNotifications(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	limit, cursor, paged, valid := paginationParams(r)
	if !valid {
		http.Error(w, "limit invalido", http.StatusBadRequest)
		return
	}
	if paged {
		notifs, nextCursor, err := h.followSvc.GetFollowsToNotifyForUserPaged(r.Context(), userID, cursor, limit)
		if err != nil {
			if errors.Is(err, services.ErrInvalidCursor) {
				http.Error(w, "cursor invalido", http.StatusBadRequest)
				return
			}
			http.Error(w, "failed to fetch notifications", http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"items":       h.mapNotifications(r.Context(), notifs),
			"next_cursor": nextCursor,
		})
		return
	}

	notifs, err := h.followSvc.GetFollowsToNotifyForUser(r.Context(), userID)
	if err != nil {
		http.Error(w, "failed to fetch notifications", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, h.mapNotifications(r.Context(), notifs))
}

func (h *SeriesFollowsHandler) mapNotifications(ctx context.Context, notifs []services.SeriesFollowsToNotify) []NotificationItem {
	items := make([]NotificationItem, 0, len(notifs))
	for _, n := range notifs {
		coverURL := ""
		if n.CoverStorageKey != "" && h.mediaSvc != nil {
			coverURL = h.mediaSvc.GetCoverURL(ctx, n.CoverStorageKey)
		}
		items = append(items, NotificationItem{
			ID:            n.ChapterID,
			Title:         "Novo capítulo: " + n.SeriesTitle,
			Message:       "Capítulo " + formatChapterNumber(n.ChapterNumber) + ": " + n.ChapterTitle,
			Cover:         coverURL,
			MangaID:       n.SeriesSlug,
			Read:          false,
			ChapterNumber: n.ChapterNumber,
			ChapterTitle:  n.ChapterTitle,
			SeriesID:      n.SeriesID,
			SeriesTitle:   n.SeriesTitle,
			SeriesSlug:    n.SeriesSlug,
			CreatedAt:     n.ChapterCreatedAt,
		})
	}
	return items
}

func formatChapterNumber(n float64) string {
	if n == float64(int64(n)) {
		return strconv.FormatInt(int64(n), 10)
	}
	return strconv.FormatFloat(n, 'f', -1, 64)
}

type MarkNotificationReadRequest struct {
	NotificationID string `json:"notificationId"`
	Read           bool   `json:"read"`
}

func (h *SeriesFollowsHandler) markNotificationRead(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	var req MarkNotificationReadRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid request", http.StatusBadRequest)
		return
	}
	if req.NotificationID == "" {
		http.Error(w, "notificationId required", http.StatusBadRequest)
		return
	}
	// For now, we mark all notifications as read by updating notified_until
	// A full implementation would track per-notification read state
	// For simplicity, we'll update the last notified chapter for the series
	// The notification ID is the chapter ID
	if req.Read {
		// Find the series for this chapter
		seriesID, err := h.followSvc.GetSeriesIDFromChapter(r.Context(), req.NotificationID)
		if err != nil {
			http.Error(w, "notification not found", http.StatusNotFound)
			return
		}
		// Update notified_until to now for this user+series
		if err := h.followSvc.UpdateNotifiedUntil(r.Context(), userID, seriesID, time.Now(), 0); err != nil {
			http.Error(w, "failed to mark as read", http.StatusInternalServerError)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (h *SeriesFollowsHandler) markAllNotificationsRead(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	// Get all series the user follows and update notified_until to now for all
	if err := h.followSvc.MarkAllNotificationsRead(r.Context(), userID); err != nil {
		http.Error(w, "failed to mark all as read", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}
