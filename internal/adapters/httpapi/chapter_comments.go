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

type ChapterCommentHandler struct {
	svc     *services.ChapterCommentService
	authSvc *services.AuthService
	limiter auth.Limiter
}

func NewChapterCommentHandler(svc *services.ChapterCommentService, authSvc *services.AuthService) *ChapterCommentHandler {
	return &ChapterCommentHandler{svc: svc, authSvc: authSvc, limiter: auth.NewMemoryLimiter()}
}

func (h *ChapterCommentHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/chapters/{chapter_id}/comments", authz.Public(), h.list)
	r.HandlePolicy(http.MethodPost, "/chapters/{chapter_id}/comments", authz.Authenticated(), h.create)
	r.HandlePolicy(http.MethodPatch, "/comments/{id}", authz.Authenticated(), h.edit)
	r.HandlePolicy(http.MethodDelete, "/comments/{id}", authz.Authenticated(), h.delete)
	r.HandlePolicy(http.MethodPut, "/comments/{id}/reaction", authz.Authenticated(), h.react)
}

func (h *ChapterCommentHandler) userID(r *http.Request) (string, bool) {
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

func (h *ChapterCommentHandler) list(w http.ResponseWriter, r *http.Request) {
	chapterID := chi.URLParam(r, "chapter_id")
	limit := 20
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	sort := r.URL.Query().Get("sort")
	items, next, err := h.svc.List(r.Context(), chapterID, r.URL.Query().Get("cursor"), limit, sort)
	if err != nil {
		http.Error(w, "erro ao listar comentarios", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "next_cursor": next})
}

func (h *ChapterCommentHandler) create(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	chapterID := chi.URLParam(r, "chapter_id")
	var in struct {
		Body     string  `json:"body"`
		ParentID *string `json:"parent_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.Body == "" {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if len(in.Body) > 10000 {
		http.Error(w, "comentario excede tamanho maximo (10000 caracteres)", http.StatusBadRequest)
		return
	}
	c, err := h.svc.Create(r.Context(), chapterID, userID, in.Body, in.ParentID)
	if err != nil {
		http.Error(w, "erro ao criar comentario", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

func (h *ChapterCommentHandler) edit(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")
	var in struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.Body == "" {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if len(in.Body) > 10000 {
		http.Error(w, "comentario excede tamanho maximo (10000 caracteres)", http.StatusBadRequest)
		return
	}
	isAdmin := false
	if err := h.svc.Edit(r.Context(), id, userID, in.Body, isAdmin); err != nil {
		if errors.Is(err, services.ErrCommentNotFound) {
			http.Error(w, "nao encontrado", http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrCommentForbidden) {
			http.Error(w, "sem permissao", http.StatusForbidden)
			return
		}
		http.Error(w, "erro ao editar", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *ChapterCommentHandler) react(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")
	count, err := h.svc.ToggleLike(r.Context(), id, userID)
	if err != nil {
		http.Error(w, "erro", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"like_count": count})
}

func (h *ChapterCommentHandler) delete(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userID(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	id := chi.URLParam(r, "id")
	isAdmin := false
	if err := h.svc.Delete(r.Context(), id, userID, isAdmin); err != nil {
		if errors.Is(err, services.ErrCommentNotFound) {
			http.Error(w, "nao encontrado", http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrCommentForbidden) {
			http.Error(w, "sem permissao", http.StatusForbidden)
			return
		}
		http.Error(w, "erro ao deletar", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}