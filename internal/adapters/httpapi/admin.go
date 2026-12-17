package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/services"
)

type AdminHandler struct {
	adminSvc      *services.AdminService
	authSvc       *services.AuthService
	chapterSvc    *services.ChapterService
	seriesSvc     *services.SeriesService
	contentTagSvc *services.ContentTagService
	genreSvc      *services.GenreService
	webhookSvc    *services.WebhookService
	settingsSvc   *services.SettingService
	imgBuilder    ports.ImageURLBuilder
}

// SetSettingsService injeta o servico de settings (opcional) para aplicar
// defaults e limites configuraveis via CMS na criacao de series/capitulos.
func (h *AdminHandler) SetSettingsService(s *services.SettingService) {
	h.settingsSvc = s
}

// SetImageBuilder injeta o ImageURLBuilder para gerar URLs assinadas.
func (h *AdminHandler) SetImageBuilder(b ports.ImageURLBuilder) {
	h.imgBuilder = b
}

func NewAdminHandler(adminSvc *services.AdminService, authSvc *services.AuthService, chapterSvc *services.ChapterService, seriesSvc *services.SeriesService, contentTagSvc *services.ContentTagService, genreSvc *services.GenreService, webhookSvc *services.WebhookService) *AdminHandler {
	return &AdminHandler{adminSvc: adminSvc, authSvc: authSvc, chapterSvc: chapterSvc, seriesSvc: seriesSvc, contentTagSvc: contentTagSvc, genreSvc: genreSvc, webhookSvc: webhookSvc}
}

func (h *AdminHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/series", authz.Require(authz.SeriesView, authz.GlobalScopeFn()), h.listSeries)
	r.HandlePolicy(http.MethodPost, "/admin/series", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.createSeries)
	r.HandlePolicy(http.MethodPatch, "/admin/series/{id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.updateSeries)
	r.HandlePolicy(http.MethodDelete, "/admin/series/{id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.deleteSeries)
	r.HandlePolicy(http.MethodGet, "/admin/users", authz.Require(authz.UserView, authz.GlobalScopeFn()), h.listUsers)
	r.HandlePolicy(http.MethodPatch, "/admin/users/{id}", authz.Require(authz.UserManage, authz.GlobalScopeFn()), h.updateUser)
	r.HandlePolicy(http.MethodGet, "/admin/users/{id}/roles", authz.Require(authz.UserView, authz.GlobalScopeFn()), h.getUserRoles)
	r.HandlePolicy(http.MethodPut, "/admin/users/{id}/roles", authz.Require(authz.UserAssignRole, authz.GlobalScopeFn()), h.setUserRoles)
	r.HandlePolicy(http.MethodGet, "/admin/chapters", authz.Require(authz.ChapterView, authz.GlobalScopeFn()), h.listChapters)
	r.HandlePolicy(http.MethodPost, "/admin/chapters", authz.Require(authz.ChapterManage, authz.GlobalScopeFn()), h.createChapter)
	r.HandlePolicy(http.MethodPatch, "/admin/chapters/{id}", authz.Require(authz.ChapterManage, authz.GlobalScopeFn()), h.updateChapter)
	r.HandlePolicy(http.MethodDelete, "/admin/chapters/{id}", authz.Require(authz.ChapterManage, authz.GlobalScopeFn()), h.deleteChapter)
	r.HandlePolicy(http.MethodPost, "/admin/chapters/bulk", authz.Require(authz.ChapterManage, authz.GlobalScopeFn()), h.bulkChapters)

	// Content Tags
	r.HandlePolicy(http.MethodGet, "/admin/content-tags", authz.Require(authz.ContentTagView, authz.GlobalScopeFn()), h.listContentTags)
	r.HandlePolicy(http.MethodGet, "/admin/tags", authz.Require(authz.ContentTagView, authz.GlobalScopeFn()), h.listContentTagsSuggestions)
	r.HandlePolicy(http.MethodGet, "/admin/tags-suggestions", authz.Require(authz.ContentTagView, authz.GlobalScopeFn()), h.listContentTagSuggestions)
	r.HandlePolicy(http.MethodPost, "/admin/content-tags", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.createContentTag)
	r.HandlePolicy(http.MethodPatch, "/admin/content-tags/{id}", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.updateContentTag)
	r.HandlePolicy(http.MethodDelete, "/admin/content-tags/{id}", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.deleteContentTag)

	// Series-Tag associations
	r.HandlePolicy(http.MethodGet, "/admin/series/{id}/tags", authz.Require(authz.SeriesView, authz.GlobalScopeFn()), h.listSeriesTags)
	r.HandlePolicy(http.MethodPost, "/admin/series/{id}/tags/{tag_id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.addTagToSeries)
	r.HandlePolicy(http.MethodDelete, "/admin/series/{id}/tags/{tag_id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.removeTagFromSeries)

	// Genres
	r.HandlePolicy(http.MethodGet, "/admin/genres", authz.Require(authz.ContentTagView, authz.GlobalScopeFn()), h.listGenres)
	r.HandlePolicy(http.MethodPost, "/admin/genres", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.createGenre)
	r.HandlePolicy(http.MethodPatch, "/admin/genres/{id}", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.updateGenre)
	r.HandlePolicy(http.MethodDelete, "/admin/genres/{id}", authz.Require(authz.ContentTagManage, authz.GlobalScopeFn()), h.deleteGenre)

	// Series-Genre associations
	r.HandlePolicy(http.MethodGet, "/admin/series/{id}/genres", authz.Require(authz.SeriesView, authz.GlobalScopeFn()), h.listSeriesGenres)
	r.HandlePolicy(http.MethodPost, "/admin/series/{id}/genres/{genre_id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.addGenreToSeries)
	r.HandlePolicy(http.MethodDelete, "/admin/series/{id}/genres/{genre_id}", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.removeGenreFromSeries)

	// Etapa 7: revisão e ordenação de páginas (reaproveita o *sql.DB do authSvc).
	orderSvc := services.NewChapterOrderService(h.authSvc.DB(), h.imgBuilder)
	NewChaptersHandler(orderSvc).RegisterRoutes(r)
}

func (h *AdminHandler) listSeries(w http.ResponseWriter, r *http.Request) {
	cursor := r.URL.Query().Get("cursor")
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}
	offset := 0
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			offset = n
		}
	}
	if offset < 0 {
		offset = 0
	}
	items, next, total, err := h.adminSvc.ListSeriesAdmin(r.Context(), cursor, limit, offset)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *AdminHandler) listUsers(w http.ResponseWriter, r *http.Request) {
	cursor := r.URL.Query().Get("cursor")
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}
	offset := 0
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			offset = n
		}
	}
	if offset < 0 {
		offset = 0
	}
	items, next, total, err := h.adminSvc.ListUsersAdmin(r.Context(), cursor, limit, offset)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *AdminHandler) updateChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}

	var in services.AdminChapterUpdate
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	if err := h.adminSvc.UpdateChapterAdmin(r.Context(), id, in); err != nil {
		if errors.Is(err, services.ErrChapterNumberConflict) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		if err.Error() == "capitulo nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AdminHandler) updateUser(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "user_id invalido", http.StatusBadRequest)
		return
	}

	var in services.AdminUserUpdate
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	if err := h.adminSvc.UpdateUserAdmin(r.Context(), id, in); err != nil {
		if err.Error() == "usuario nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type UserRolesResponse struct {
	RoleIDs []string `json:"role_ids"`
}

type SetUserRolesRequest struct {
	RoleIDs []string `json:"role_ids"`
}

func (h *AdminHandler) getUserRoles(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "user_id invalido", http.StatusBadRequest)
		return
	}

	roleIDs, err := h.adminSvc.GetUserRoles(r.Context(), id)
	if err != nil {
		if err.Error() == "usuario nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, UserRolesResponse{RoleIDs: roleIDs})
}

func (h *AdminHandler) setUserRoles(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "user_id invalido", http.StatusBadRequest)
		return
	}

	var in SetUserRolesRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	// Get the current user ID from context for granted_by
	var grantedBy string
	if p, ok := auth.PrincipalFromContext(r.Context()); ok {
		grantedBy = p.UserID.String()
	}

	if err := h.adminSvc.SetUserRoles(r.Context(), id, in.RoleIDs, grantedBy); err != nil {
		if err.Error() == "usuario nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if strings.Contains(err.Error(), "role nao encontrado") {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *AdminHandler) listChapters(w http.ResponseWriter, r *http.Request) {
	cursor := r.URL.Query().Get("cursor")
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}
	offset := 0
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			offset = n
		}
	}
	if offset < 0 {
		offset = 0
	}
	seriesID := r.URL.Query().Get("series_id")
	if seriesID == "" {
		seriesID = r.URL.Query().Get("series")
	}
	state := r.URL.Query().Get("state")
	items, next, total, err := h.chapterSvc.ListAdmin(r.Context(), seriesID, state, cursor, limit, offset)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *AdminHandler) createChapter(w http.ResponseWriter, r *http.Request) {
	var in services.CreateChapterInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	ch, err := h.chapterSvc.Create(r.Context(), in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, ch)
}

func (h *AdminHandler) deleteChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "chapter_id invalido", http.StatusBadRequest)
		return
	}
	if err := h.chapterSvc.Delete(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type bulkChapterItemResult struct {
	ID    string `json:"id"`
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

type bulkChapterRequest struct {
	IDs    []string `json:"ids"`
	Action string   `json:"action"`
}

// bulkChapters executa uma acao em lote (delete|publish|unpublish) sobre um
// conjunto de capítulos. Cada id e processado individualmente; falhas parciais
// sao reportadas por id sem abortar o lote.
func (h *AdminHandler) bulkChapters(w http.ResponseWriter, r *http.Request) {
	var in bulkChapterRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if len(in.IDs) == 0 {
		http.Error(w, "ids obrigatorio", http.StatusBadRequest)
		return
	}
	if len(in.IDs) > 500 {
		http.Error(w, "no maximo 500 ids por lote", http.StatusBadRequest)
		return
	}

	results := make([]bulkChapterItemResult, 0, len(in.IDs))
	okCount := 0
	for _, id := range in.IDs {
		var err error
		switch in.Action {
		case "delete":
			err = h.chapterSvc.Delete(r.Context(), id)
		case "publish":
			_, err = h.chapterSvc.Publish(r.Context(), id)
		case "unpublish":
			_, err = h.chapterSvc.Unpublish(r.Context(), id)
		default:
			http.Error(w, "acao invalida (delete|publish|unpublish)", http.StatusBadRequest)
			return
		}
		res := bulkChapterItemResult{ID: id, OK: err == nil}
		if err != nil {
			res.Error = err.Error()
		} else {
			okCount++
		}
		results = append(results, res)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"action":  in.Action,
		"total":   len(in.IDs),
		"ok":      okCount,
		"failed":  len(in.IDs) - okCount,
		"results": results,
	})
}

func (h *AdminHandler) createSeries(w http.ResponseWriter, r *http.Request) {
	var in services.CreateSeriesInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	s, err := h.seriesSvc.Create(r.Context(), in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	// Dispatch webhook for series.created
	if h.webhookSvc != nil {
		data := map[string]any{
			"series_id": s.ID,
			"title":     s.Title,
			"slug":      s.Slug,
			"synopsis":  s.Synopsis,
			"type":      s.Type,
			"status":    s.Status,
		}
		if err := h.webhookSvc.DispatchWebhookAsync(r.Context(), services.WebhookEventSeriesCreated, data); err != nil {
			slog.Warn("failed to dispatch webhook", "series_id", s.ID, "err", err)
		}
	}
	writeJSON(w, http.StatusCreated, s)
}

func (h *AdminHandler) updateSeries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	var in services.UpdateSeriesInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	s, err := h.seriesSvc.Update(r.Context(), id, in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, s)
}

func (h *AdminHandler) deleteSeries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "series_id invalido", http.StatusBadRequest)
		return
	}
	if err := h.seriesSvc.Delete(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ===== Content Tags =====

func (h *AdminHandler) listContentTags(w http.ResponseWriter, r *http.Request) {
	cursor := r.URL.Query().Get("cursor")
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}
	category := r.URL.Query().Get("category")
	items, next, total, err := h.contentTagSvc.ListContentTags(r.Context(), cursor, limit, category)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *AdminHandler) listContentTagsSuggestions(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	category := r.URL.Query().Get("category")
	items, _, _, err := h.contentTagSvc.ListContentTags(r.Context(), "", 20, category)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	// Filtrar por query (case-insensitive, prefix match em label e slug)
	filtered := make([]services.ContentTag, 0, len(items))
	qLower := strings.ToLower(q)
	for _, t := range items {
		if q == "" || strings.HasPrefix(strings.ToLower(t.Label), qLower) || strings.HasPrefix(strings.ToLower(t.Slug), qLower) {
			filtered = append(filtered, t)
		}
	}
	writeJSON(w, http.StatusOK, filtered)
}

// listContentTagSuggestions retorna sugestões de tags com objetos completos
// (slug, label, category, color) para uso no cadastro/edição de séries.
func (h *AdminHandler) listContentTagSuggestions(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	category := r.URL.Query().Get("category")
	items, _, _, err := h.contentTagSvc.ListContentTags(r.Context(), "", 100, category)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	qLower := strings.ToLower(q)
	out := make([]services.ContentTag, 0, len(items))
	for _, t := range items {
		if q == "" || strings.HasPrefix(strings.ToLower(t.Label), qLower) || strings.HasPrefix(strings.ToLower(t.Slug), qLower) {
			out = append(out, t)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *AdminHandler) createContentTag(w http.ResponseWriter, r *http.Request) {
	var in services.CreateContentTagInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	tag, err := h.contentTagSvc.CreateContentTag(r.Context(), in)
	if err != nil {
		if errors.Is(err, services.ErrContentTagSlugExists) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		if errors.Is(err, services.ErrInvalidCategory) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, tag)
}

func (h *AdminHandler) updateContentTag(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "tag_id invalido", http.StatusBadRequest)
		return
	}
	var in services.UpdateContentTagInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	tag, err := h.contentTagSvc.UpdateContentTag(r.Context(), id, in)
	if err != nil {
		if errors.Is(err, services.ErrContentTagNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrContentTagSlugExists) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		if errors.Is(err, services.ErrInvalidCategory) {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, tag)
}

func (h *AdminHandler) deleteContentTag(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "tag_id invalido", http.StatusBadRequest)
		return
	}
	err := h.contentTagSvc.DeleteContentTag(r.Context(), id)
	if err != nil {
		if errors.Is(err, services.ErrContentTagNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrContentTagInUse) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ===== Series-Tag Associations =====

func (h *AdminHandler) listSeriesTags(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	if seriesID == "" {
		http.Error(w, "series_id obrigatorio", http.StatusBadRequest)
		return
	}
	tags, err := h.contentTagSvc.ListSeriesTags(r.Context(), seriesID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": tags,
		"total": len(tags),
	})
}

func (h *AdminHandler) addTagToSeries(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	tagID := chi.URLParam(r, "tag_id")
	if seriesID == "" || tagID == "" {
		http.Error(w, "series_id e tag_id obrigatorios", http.StatusBadRequest)
		return
	}
	st, err := h.contentTagSvc.AddTagToSeries(r.Context(), seriesID, tagID)
	if err != nil {
		if errors.Is(err, services.ErrSeriesNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrTagNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, st)
}

func (h *AdminHandler) removeTagFromSeries(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	tagID := chi.URLParam(r, "tag_id")
	if seriesID == "" || tagID == "" {
		http.Error(w, "series_id e tag_id obrigatorios", http.StatusBadRequest)
		return
	}
	err := h.contentTagSvc.RemoveTagFromSeries(r.Context(), seriesID, tagID)
	if err != nil {
		if errors.Is(err, services.ErrSeriesNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrTagNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ===== Genres =====

func (h *AdminHandler) listGenres(w http.ResponseWriter, r *http.Request) {
	cursor := r.URL.Query().Get("cursor")
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			limit = n
		}
	}
	if limit > 200 {
		limit = 200
	}
	items, next, total, err := h.genreSvc.ListGenres(r.Context(), cursor, limit)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":       items,
		"next_cursor": next,
		"total":       total,
	})
}

func (h *AdminHandler) createGenre(w http.ResponseWriter, r *http.Request) {
	var in services.CreateGenreInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	g, err := h.genreSvc.CreateGenre(r.Context(), in)
	if err != nil {
		if errors.Is(err, services.ErrGenreSlugExists) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, g)
}

func (h *AdminHandler) updateGenre(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "genero_id invalido", http.StatusBadRequest)
		return
	}
	var in services.UpdateGenreInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	g, err := h.genreSvc.UpdateGenre(r.Context(), id, in)
	if err != nil {
		if errors.Is(err, services.ErrGenreNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrGenreSlugExists) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, g)
}

func (h *AdminHandler) deleteGenre(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "genero_id invalido", http.StatusBadRequest)
		return
	}
	err := h.genreSvc.DeleteGenre(r.Context(), id)
	if err != nil {
		if errors.Is(err, services.ErrGenreNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrGenreInUse) {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ===== Series-Genre Associations =====

func (h *AdminHandler) listSeriesGenres(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	if seriesID == "" {
		http.Error(w, "series_id obrigatorio", http.StatusBadRequest)
		return
	}
	genres, err := h.genreSvc.ListSeriesGenres(r.Context(), seriesID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": genres,
		"total": len(genres),
	})
}

func (h *AdminHandler) addGenreToSeries(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	genreID := chi.URLParam(r, "genre_id")
	if seriesID == "" || genreID == "" {
		http.Error(w, "series_id e genre_id obrigatorios", http.StatusBadRequest)
		return
	}
	st, err := h.genreSvc.AddGenreToSeries(r.Context(), seriesID, genreID)
	if err != nil {
		if errors.Is(err, services.ErrSeriesNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrGenreNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, st)
}

func (h *AdminHandler) removeGenreFromSeries(w http.ResponseWriter, r *http.Request) {
	seriesID := chi.URLParam(r, "id")
	genreID := chi.URLParam(r, "genre_id")
	if seriesID == "" || genreID == "" {
		http.Error(w, "series_id e genre_id obrigatorios", http.StatusBadRequest)
		return
	}
	err := h.genreSvc.RemoveGenreFromSeries(r.Context(), seriesID, genreID)
	if err != nil {
		if errors.Is(err, services.ErrSeriesNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if errors.Is(err, services.ErrGenreNotFound) {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
