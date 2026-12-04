package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type ReadingHistoryHandler struct {
	historySvc *services.ReadingHistoryService
	authSvc    *services.AuthService
	limiter    auth.Limiter
}

func NewReadingHistoryHandler(historySvc *services.ReadingHistoryService, authSvc *services.AuthService) *ReadingHistoryHandler {
	return &ReadingHistoryHandler{historySvc: historySvc, authSvc: authSvc, limiter: auth.NewMemoryLimiter()}
}

func (h *ReadingHistoryHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodPut, "/me/reading-progress", authz.Authenticated(), h.putProgress)
	r.HandlePolicy(http.MethodGet, "/me/reading-progress/{series_id}", authz.Authenticated(), h.getProgress)
	r.HandlePolicy(http.MethodGet, "/me/chapter-reads", authz.Authenticated(), h.getChapterReads)
	r.HandlePolicy(http.MethodGet, "/me/reading-history", authz.Authenticated(), h.listHistory)
	r.HandlePolicy(http.MethodDelete, "/me/reading-history/{series_id}", authz.Authenticated(), h.deleteSeries)
	r.HandlePolicy(http.MethodDelete, "/me/reading-history", authz.Authenticated(), h.deleteAll)
	r.HandlePolicy(http.MethodGet, "/me/history-enabled", authz.Authenticated(), h.getHistoryEnabled)
	r.HandlePolicy(http.MethodPut, "/me/history-enabled", authz.Authenticated(), h.putHistoryEnabled)
}

func (h *ReadingHistoryHandler) userIDFromSession(r *http.Request) (string, bool) {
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

type putProgressRequest struct {
	SeriesID  string `json:"series_id"`
	ChapterID string `json:"chapter_id"`
	Page      int    `json:"page"`
	PageCount int    `json:"page_count"`
	ClientTs  int64  `json:"client_ts"`
}

func (h *ReadingHistoryHandler) putProgress(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	// rate limit per user
	d, _ := h.limiter.Allow(r.Context(), "rh:"+userID, auth.Rule{Limit: 60, Window: time.Minute})
	if !d.Allowed {
		w.Header().Set("Retry-After", d.RetryAfter.String())
		http.Error(w, "rate limited", http.StatusTooManyRequests)
		return
	}

	var in putProgressRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.SeriesID == "" || in.ChapterID == "" {
		http.Error(w, "series_id e chapter_id obrigatorios", http.StatusBadRequest)
		return
	}
	if in.Page < 1 {
		in.Page = 1
	}
	if in.PageCount < 0 {
		http.Error(w, "page_count invalido", http.StatusBadRequest)
		return
	}
	// Validate client timestamp: must be positive and not absurdly far in the future.
	if in.ClientTs < 0 {
		http.Error(w, "client_ts invalido", http.StatusBadRequest)
		return
	}
	if in.ClientTs > time.Now().Add(1*time.Hour).UnixMilli() {
		http.Error(w, "client_ts muito no futuro", http.StatusBadRequest)
		return
	}

	if err := h.historySvc.RecordProgress(r.Context(), userID, in.SeriesID, in.ChapterID, in.Page, in.PageCount, in.ClientTs); err != nil {
		if errors.Is(err, services.ErrReadingChapterNotFound) {
			http.Error(w, "capitulo nao encontrado", http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrReadingSeriesNotFound) {
			http.Error(w, "serie nao encontrada", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ReadingHistoryHandler) getProgress(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	seriesID := chi.URLParam(r, "series_id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	p, ids, err := h.historySvc.GetProgress(r.Context(), userID, seriesID)
	if err != nil {
		http.Error(w, "erro ao buscar progresso", http.StatusInternalServerError)
		return
	}
	if p == nil {
		writeJSON(w, http.StatusOK, map[string]any{"series_id": seriesID, "read_chapter_ids": idsOrEmpty(ids)})
		return
	}
	p.ReadChapterIDs = idsOrEmpty(ids)
	writeJSON(w, http.StatusOK, p)
}

func (h *ReadingHistoryHandler) getChapterReads(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	seriesID := r.URL.Query().Get("series_id")
	if seriesID == "" {
		http.Error(w, "series_id obrigatorio", http.StatusBadRequest)
		return
	}
	_, ids, err := h.historySvc.GetProgress(r.Context(), userID, seriesID)
	if err != nil {
		http.Error(w, "erro ao buscar capitulos lidos", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"chapter_ids": idsOrEmpty(ids)})
}

func (h *ReadingHistoryHandler) listHistory(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	cursor := r.URL.Query().Get("cursor")
	limit := 20
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	items, next, err := h.historySvc.ListHistory(r.Context(), userID, cursor, limit)
	if err != nil {
		http.Error(w, "erro ao listar historico", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
	})
}

func (h *ReadingHistoryHandler) deleteSeries(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	seriesID := chi.URLParam(r, "series_id")
	if seriesID == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	if err := h.historySvc.DeleteSeries(r.Context(), userID, seriesID); err != nil {
		http.Error(w, "erro ao remover historico", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ReadingHistoryHandler) deleteAll(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	if err := h.historySvc.DeleteAll(r.Context(), userID); err != nil {
		http.Error(w, "erro ao limpar historico", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ReadingHistoryHandler) getHistoryEnabled(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	enabled, err := h.historySvc.GetHistoryEnabled(r.Context(), userID)
	if err != nil {
		http.Error(w, "erro ao buscar preferencia", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"history_enabled": enabled})
}

func (h *ReadingHistoryHandler) putHistoryEnabled(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	var in struct {
		Enabled bool `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if err := h.historySvc.SetHistoryEnabled(r.Context(), userID, in.Enabled); err != nil {
		http.Error(w, "erro ao atualizar preferencia", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func idsOrEmpty(ids []string) []string {
	if ids == nil {
		return []string{}
	}
	return ids
}

var _ = base64.StdEncoding
var _ = strings.TrimSpace
