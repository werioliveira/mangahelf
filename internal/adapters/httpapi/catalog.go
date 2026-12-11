package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type CatalogHandler struct {
	seriesSvc     *services.SeriesService
	chapterSvc    *services.ChapterService
	contentTagSvc *services.ContentTagService
	genreSvc      *services.GenreService
}

func NewCatalogHandler(seriesSvc *services.SeriesService, chapterSvc *services.ChapterService, contentTagSvc *services.ContentTagService, genreSvc *services.GenreService) *CatalogHandler {
	return &CatalogHandler{seriesSvc: seriesSvc, chapterSvc: chapterSvc, contentTagSvc: contentTagSvc, genreSvc: genreSvc}
}

func (h *CatalogHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/series", authz.Public(), h.listSeries)
	r.HandlePolicy(http.MethodPost, "/series", authz.Require(authz.SeriesManage, authz.GlobalScopeFn()), h.createSeries)
	r.HandlePolicy(http.MethodGet, "/series/{id}", authz.Public(), h.getSeries)
	r.HandlePolicy(http.MethodGet, "/series/by-slug/{slug}", authz.Public(), h.getSeriesBySlug)
	r.HandlePolicy(http.MethodPut, "/series/{id}", authz.Require(authz.SeriesEdit, h.scopeSeries()), h.updateSeries)
	r.HandlePolicy(http.MethodDelete, "/series/{id}", authz.Require(authz.SeriesManage, h.scopeSeries()), h.deleteSeries)

	r.HandlePolicy(http.MethodGet, "/chapters", authz.Public(), h.listChapters)
	r.HandlePolicy(http.MethodPost, "/chapters", authz.Require(authz.ChapterManage, h.scopeSeries()), h.createChapter)
	r.HandlePolicy(http.MethodGet, "/chapters/{id}", authz.Public(), h.getChapter)
	r.HandlePolicy(http.MethodPut, "/chapters/{id}", authz.Require(authz.ChapterManage, h.scopeChapter()), h.updateChapter)
	r.HandlePolicy(http.MethodDelete, "/chapters/{id}", authz.Require(authz.ChapterManage, h.scopeChapter()), h.deleteChapter)
	r.HandlePolicy(http.MethodGet, "/chapters/lookup", authz.Public(), h.lookupChapter)

	r.HandlePolicy(http.MethodGet, "/filters", authz.Public(), h.ListFilters)
}

func (h *CatalogHandler) scopeSeries() authz.ScopeFn {
	return func(r *http.Request) (authz.Scope, error) {
		id := chi.URLParam(r, "id")
		if id == "" {
			return authz.Scope{}, errors.New("missing series id")
		}
		s, err := h.seriesSvc.Get(r.Context(), id)
		if err != nil {
			return authz.Scope{}, err
		}
		gid, err := uuid.Parse(s.GroupID)
		if err != nil {
			return authz.Scope{}, errors.New("invalid group id")
		}
		return authz.GroupScope(gid), nil
	}
}

func (h *CatalogHandler) scopeChapter() authz.ScopeFn {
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

func decodeBody(r *http.Request, v any) error {
	return json.NewDecoder(r.Body).Decode(v)
}

// --- Series ---

func (h *CatalogHandler) listSeries(w http.ResponseWriter, r *http.Request) {
	publicOnly := r.URL.Query().Get("public_only") == "true"
	q := r.URL.Query().Get("q")
	typ := r.URL.Query().Get("type")
	status := r.URL.Query().Get("status")
	access := r.URL.Query().Get("access")
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	offset, _ := strconv.Atoi(r.URL.Query().Get("offset"))
	if limit <= 0 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}

	includeAdult := false
	if c, err := r.Cookie("include_adult"); err == nil && c.Value == "true" {
		includeAdult = true
	}

	list, total, err := h.seriesSvc.ListFiltered(r.Context(), publicOnly, q, typ, status, access, limit, offset, includeAdult)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list, "total": total, "limit": limit, "offset": offset})
}

func (h *CatalogHandler) createSeries(w http.ResponseWriter, r *http.Request) {
	var in services.CreateSeriesInput
	if err := decodeBody(r, &in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	st, err := h.seriesSvc.Create(r.Context(), in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, st)
}

func (h *CatalogHandler) getSeries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	st, err := h.seriesSvc.Get(r.Context(), id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "serie nao encontrada", http.StatusNotFound)
			return
		}
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *CatalogHandler) getSeriesBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	st, err := h.seriesSvc.GetBySlug(r.Context(), slug)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "serie nao encontrada", http.StatusNotFound)
			return
		}
		http.Error(w, "erro interno", http.StatusInternalServerError)
		return
	}
	if st.PublicationStatus != "published" {
		http.Error(w, "serie nao encontrada", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *CatalogHandler) updateSeries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var in services.UpdateSeriesInput
	if err := decodeBody(r, &in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	st, err := h.seriesSvc.Update(r.Context(), id, in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *CatalogHandler) deleteSeries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if err := h.seriesSvc.Delete(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// --- Chapters ---

func (h *CatalogHandler) listChapters(w http.ResponseWriter, r *http.Request) {
	limit, cursor, paged, valid := paginationParams(r)
	if !valid {
		http.Error(w, "limit invalido", http.StatusBadRequest)
		return
	}
	if paged {
		list, nextCursor, err := h.chapterSvc.ListPaged(r.Context(), r.URL.Query().Get("series_id"), cursor, limit)
		if err != nil {
			if errors.Is(err, services.ErrInvalidCursor) {
				http.Error(w, "cursor invalido", http.StatusBadRequest)
				return
			}
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if list == nil {
			list = []services.Chapter{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": list, "next_cursor": nextCursor})
		return
	}
	list, err := h.chapterSvc.List(r.Context(), r.URL.Query().Get("series_id"), true)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, list)
}

func (h *CatalogHandler) createChapter(w http.ResponseWriter, r *http.Request) {
	var in services.CreateChapterInput
	if err := decodeBody(r, &in); err != nil {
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

func (h *CatalogHandler) getChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	ch, err := h.chapterSvc.Get(r.Context(), id)
	if err != nil {
		http.Error(w, "capitulo nao encontrado", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, ch)
}

func (h *CatalogHandler) updateChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var in services.UpdateChapterInput
	if err := decodeBody(r, &in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	ch, err := h.chapterSvc.Update(r.Context(), id, in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, ch)
}

func (h *CatalogHandler) deleteChapter(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if err := h.chapterSvc.Delete(r.Context(), id); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *CatalogHandler) lookupChapter(w http.ResponseWriter, r *http.Request) {
	seriesSlug := r.URL.Query().Get("series_slug")
	numberStr := r.URL.Query().Get("number")
	if seriesSlug == "" || numberStr == "" {
		http.Error(w, "series_slug e number sao obrigatorios", http.StatusBadRequest)
		return
	}
	ch, err := h.chapterSvc.LookupBySeriesAndNumber(r.Context(), seriesSlug, numberStr)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "capitulo nao encontrado", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":        ch.ID,
		"series_id": ch.SeriesID,
		"number":    ch.Number,
		"title":     ch.Title,
		"state":     ch.State,
		"access":    ch.Access,
		"public_at": ch.PublicAt,
	})
}

// filterOption representa uma opção de filtro (valor + rótulo).
type filterOption struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// filtersResponse é o payload de GET /filters.
type filtersResponse struct {
	Types       []filterOption `json:"types"`
	Statuses    []filterOption `json:"statuses"`
	Accesses    []filterOption `json:"accesses"`
	Genres      []filterOption `json:"genres"`
	SortOptions []filterOption `json:"sortOptions"`
}

// ListFilters retorna os valores disponíveis para os filtros de busca,
// populados a partir do banco de dados quando possível.
func (h *CatalogHandler) ListFilters(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	types, err := h.seriesSvc.ListDistinctTypes(ctx)
	if err != nil {
		types = []string{"Manga", "Manhwa", "Manhua"}
	}
	statuses, err := h.seriesSvc.ListDistinctStatuses(ctx)
	if err != nil {
		statuses = []string{"ongoing", "completed", "hiatus", "cancelled"}
	}
	accesses, err := h.seriesSvc.ListDistinctAccesses(ctx)
	if err != nil {
		accesses = []string{"public", "vip_only", "early_access"}
	}

	genres := []filterOption{}
	if h.genreSvc != nil {
		// buscar todos os gêneros (sem paginação, usar limite alto)
		genreItems, _, _, err := h.genreSvc.ListGenres(ctx, "", 500)
		if err == nil {
			for _, g := range genreItems {
				genres = append(genres, filterOption{Value: g.Slug, Label: g.Label})
			}
		}
	}
	// fallback para gêneros estáticos se nenhum cadastrado
	if len(genres) == 0 {
		for _, g := range []string{"Ação", "Aventura", "Comédia", "Drama", "Fantasia", "Ficção Científica", "Romance", "Terror", "Mistério", "Slice of Life", "Esportes", "Artes Marciais", "Cultivo", "Isekai", "Sobrenatural", "Histórico", "Escolar", "Psicológico", "Seinen", "Shounen", "Shoujo", "Josei", "Ecchi", "Harem", "Mecha", "Militar", "Música", "Vida Cotidiana"} {
			genres = append(genres, filterOption{Value: g, Label: g})
		}
	}

	writeJSON(w, http.StatusOK, filtersResponse{
		Types:    toOptions(types),
		Statuses: toOptions(statuses),
		Accesses: toOptions(accesses),
		Genres:   genres,
		SortOptions: []filterOption{
			{Value: "relevance", Label: "Relevância"},
			{Value: "views", Label: "Mais visualizados"},
			{Value: "rating", Label: "Melhor avaliado"},
			{Value: "updated", Label: "Atualizado recentemente"},
		},
	})
}

func toOptions(values []string) []filterOption {
	out := make([]filterOption, 0, len(values))
	for _, v := range values {
		out = append(out, filterOption{Value: v, Label: v})
	}
	return out
}
