package httpapi

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
	"log/slog"
)

type PublishHandler struct {
	chapterSvc *services.ChapterService
	followSvc  *services.FollowService
	webhookSvc *services.WebhookService
	db         *sql.DB
}

func NewPublishHandler(chapterSvc *services.ChapterService, followSvc *services.FollowService, webhookSvc *services.WebhookService, db *sql.DB) *PublishHandler {
	return &PublishHandler{chapterSvc: chapterSvc, followSvc: followSvc, webhookSvc: webhookSvc, db: db}
}

func (h *PublishHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/publish", authz.Require(authz.ChapterPublish, h.scopeChapter()), h.publishChapter)
	r.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/unpublish", authz.Require(authz.ChapterPublish, h.scopeChapter()), h.unpublishChapter)
	r.HandlePolicy(http.MethodPost, "/admin/batches/{id}/publish", authz.Require(authz.ChapterPublish, h.scopeBatch()), h.publishBatch)
}

func (h *PublishHandler) scopeChapter() authz.ScopeFn {
	return func(r *http.Request) (authz.Scope, error) {
		id := chi.URLParam(r, "id")
		if id == "" {
			return authz.Scope{}, errors.New("missing chapter id")
		}
		ch, err := h.chapterSvc.Get(r.Context(), id)
		if err != nil {
			return authz.Scope{}, err
		}
		gid, err := uuid.Parse(ch.GroupID)
		if err != nil {
			return authz.Scope{}, errors.New("invalid group id")
		}
		return authz.GroupScope(gid), nil
	}
}

func (h *PublishHandler) scopeBatch() authz.ScopeFn {
	return func(r *http.Request) (authz.Scope, error) {
		id := chi.URLParam(r, "id")
		if id == "" {
			return authz.Scope{}, errors.New("missing batch id")
		}
		var gid string
		err := h.db.QueryRowContext(r.Context(), `
			SELECT s.group_id
			FROM upload_batches b
			JOIN series s ON s.id = b.series_id
			WHERE b.id=$1`, id).Scan(&gid)
		if err == sql.ErrNoRows {
			return authz.Scope{}, errors.New("batch nao encontrado")
		}
		if err != nil {
			return authz.Scope{}, err
		}
		parsed, err := uuid.Parse(gid)
		if err != nil {
			return authz.Scope{}, errors.New("invalid group id")
		}
		return authz.GroupScope(parsed), nil
	}
}

func (h *PublishHandler) publishChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}
	ch, err := h.chapterSvc.Publish(r.Context(), id)
	if err != nil {
		if isNotFound(err) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	// Notify followers of the series about the new chapter
	if h.followSvc != nil && ch.SeriesID != "" {
		now := time.Now()
		if err := h.followSvc.NotifyFollowersOfSeries(r.Context(), ch.SeriesID, now); err != nil {
			slog.Warn("failed to notify followers", "series_id", ch.SeriesID, "err", err)
		}
	}
	// Dispatch webhook for chapter.published
	if h.webhookSvc != nil && ch.SeriesID != "" {
		data := map[string]any{
			"chapter_id":   ch.ID,
			"series_id":    ch.SeriesID,
			"number":       ch.Number,
			"title":        ch.Title,
			"public_at":    ch.PublicAt,
			"series_title": ch.SeriesTitle,
		}
		if err := h.webhookSvc.DispatchWebhookAsync(r.Context(), services.WebhookEventChapterPublished, data); err != nil {
			slog.Warn("failed to dispatch webhook", "series_id", ch.SeriesID, "err", err)
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": ch.ID, "state": ch.State, "public_at": ch.PublicAt})
}

func (h *PublishHandler) unpublishChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}
	ch, err := h.chapterSvc.Unpublish(r.Context(), id)
	if err != nil {
		if isNotFound(err) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": ch.ID, "state": ch.State})
}

func (h *PublishHandler) publishBatch(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "batch_id invalido", http.StatusBadRequest)
		return
	}
	if _, err := uuid.Parse(id); err != nil {
		http.Error(w, "batch_id invalido", http.StatusBadRequest)
		return
	}
	published, skipped, err := h.chapterSvc.PublishBatch(r.Context(), id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	// Notify followers for each series that had chapters published
	if h.followSvc != nil {
		seriesNotified := make(map[string]bool)
		now := time.Now()
		for _, ch := range published {
			if ch.SeriesID != "" && !seriesNotified[ch.SeriesID] {
				if err := h.followSvc.NotifyFollowersOfSeries(r.Context(), ch.SeriesID, now); err != nil {
					slog.Warn("failed to notify followers", "series_id", ch.SeriesID, "err", err)
				}
				seriesNotified[ch.SeriesID] = true
			}
		}
	}
	// Dispatch webhook for chapter.published for each series
	if h.webhookSvc != nil {
		seriesNotified := make(map[string]bool)
		for _, ch := range published {
			if ch.SeriesID != "" && !seriesNotified[ch.SeriesID] {
				data := map[string]any{
					"chapter_id":   ch.ID,
					"series_id":    ch.SeriesID,
					"number":       ch.Number,
					"title":        ch.Title,
					"public_at":    ch.PublicAt,
					"series_title": ch.SeriesTitle,
				}
				if err := h.webhookSvc.DispatchWebhookAsync(r.Context(), services.WebhookEventChapterPublished, data); err != nil {
					slog.Warn("failed to dispatch webhook", "series_id", ch.SeriesID, "err", err)
				}
				seriesNotified[ch.SeriesID] = true
			}
		}
	}
	out := make([]map[string]any, len(published))
	for i, ch := range published {
		out[i] = map[string]any{"id": ch.ID, "state": ch.State, "series_id": ch.SeriesID}
	}
	skippedOut := make([]map[string]any, len(skipped))
	for i, ch := range skipped {
		reason := ""
		if ch.HasConflict {
			reason = "conflito de numeração"
		} else if ch.NumberAmbiguous {
			reason = "número ambíguo"
		}
		skippedOut[i] = map[string]any{"id": ch.ID, "state": ch.State, "series_id": ch.SeriesID, "reason": reason}
	}
	writeJSON(w, http.StatusOK, map[string]any{"published": out, "skipped": skippedOut})
}

func isNotFound(err error) bool {
	return err != nil && (errors.Is(err, sql.ErrNoRows) || contains(err.Error(), "nao encontrado"))
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (func() bool {
		for i := 0; i+len(sub) <= len(s); i++ {
			if s[i:i+len(sub)] == sub {
				return true
			}
		}
		return false
	})()
}
