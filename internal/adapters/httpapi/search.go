package httpapi

import (
	"encoding/json"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/services"
)

type SearchHandler struct {
	searchSvc    *services.SearchService
	seriesSvc    *services.SeriesService
	imgBuilder   ports.ImageURLBuilder
}

func NewSearchHandler(searchSvc *services.SearchService, seriesSvc *services.SeriesService, imgBuilder ports.ImageURLBuilder) *SearchHandler {
	return &SearchHandler{
		searchSvc:  searchSvc,
		seriesSvc:  seriesSvc,
		imgBuilder: imgBuilder,
	}
}

// Search é o handler HTTP para GET /search (exportado para uso com middleware customizado)
func (h *SearchHandler) Search(w http.ResponseWriter, r *http.Request) {
	h.search(w, r)
}

func (h *SearchHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/search", authz.Public(), h.Search)
}

type searchSeriesResult struct {
	ID          string       `json:"id"`
	Title       string       `json:"title"`
	Slug        string       `json:"slug"`
	Synopsis    string       `json:"synopsis"`
	Access      string       `json:"access"`
	GroupID     *string      `json:"group_id"`
	Rank        int          `json:"rank"`
	Chapters    int          `json:"chapters"`
	Type        string       `json:"type"`
	Status      string       `json:"status"`
	Rating      float64      `json:"rating"`
	CoverURL    string       `json:"cover_url"`
	Tags        []services.ContentTag `json:"tags,omitempty"`
}

// Valores permitidos para filtros (allowlist)
var (
	allowedTypes   = map[string]bool{"manga": true, "manhwa": true, "manhua": true}
	allowedStatus  = map[string]bool{"ongoing": true, "completed": true, "hiatus": true, "cancelled": true}
	allowedAccess  = map[string]bool{"public": true, "vip_only": true, "early_access": true}
	allowedSort    = map[string]bool{"relevance": true, "views": true, "rating": true, "updated": true}
	// Gêneros válidos (demography values) - pode expandir conforme necessário
	allowedGenres = map[string]bool{
		"shounen": true, "shoujo": true, "seinen": true, "josei": true,
		"kodomo": true, "unspecified": true,
	}
)

func validateFilter(key, value string, allowed map[string]bool) bool {
	if value == "" {
		return true // vazio = não filtrar
	}
	_, ok := allowed[strings.ToLower(value)]
	return ok
}

func (h *SearchHandler) search(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	// Se query vazia, permitir busca apenas com filtros (retorna populares)
	if q == "" && r.URL.Query().Get("genre") == "" && r.URL.Query().Get("content_genre") == "" && r.URL.Query().Get("type") == "" && r.URL.Query().Get("status") == "" && r.URL.Query().Get("access") == "" && r.URL.Query().Get("sort") == "" {
		http.Error(w, "query 'q' ou pelo menos um filtro é obrigatório", http.StatusBadRequest)
		return
	}

	limit := 20
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 100 {
			limit = n
		}
	}
	offset := 0
	if v := r.URL.Query().Get("offset"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			offset = n
		}
	}
	publicOnly := r.URL.Query().Get("public_only") == "true"
	genre := r.URL.Query().Get("genre")         // demography
	contentGenre := r.URL.Query().Get("content_genre") // content genre (series.genre)
	typ := r.URL.Query().Get("type")
	status := r.URL.Query().Get("status")
	access := r.URL.Query().Get("access")
	sortBy := r.URL.Query().Get("sort")
	cursor := r.URL.Query().Get("cursor")
	tag := r.URL.Query().Get("tag")
	genreSlugs := r.URL.Query().Get("genre_slugs")

	// Ler preferência de conteúdo adulto do cookie (default: false = ocultar +18).
	// O parâmetro include_adult=true também é aceito: o web já o envia junto do
	// cookie, e clientes sem cookie jar (mobile) dependem só dele.
	includeAdult := r.URL.Query().Get("include_adult") == "true"
	if c, err := r.Cookie("include_adult"); err == nil && c.Value == "true" {
		includeAdult = true
	}

	// Validar filtros (allowlist)
	if !validateFilter("genre", genre, allowedGenres) {
		http.Error(w, "gênero inválido", http.StatusBadRequest)
		return
	}
	if !validateFilter("type", typ, allowedTypes) {
		http.Error(w, "tipo inválido", http.StatusBadRequest)
		return
	}
	if !validateFilter("status", status, allowedStatus) {
		http.Error(w, "status inválido", http.StatusBadRequest)
		return
	}
	if !validateFilter("access", access, allowedAccess) {
		http.Error(w, "acesso inválido", http.StatusBadRequest)
		return
	}
	if !validateFilter("sort", sortBy, allowedSort) {
		http.Error(w, "ordenação inválida", http.StatusBadRequest)
		return
	}
	// Tag não tem allowlist fixa, validar formato slug se fornecido
	if tag != "" {
		if !isValidSlug(tag) {
			http.Error(w, "tag inválida", http.StatusBadRequest)
			return
		}
	}

	result, err := h.searchSvc.Search(r.Context(), services.SearchInput{
		Query:        q,
		Limit:        limit,
		Offset:       offset,
		PublicOnly:   publicOnly,
		Genre:        genre,
		ContentGenre: contentGenre,
		GenreSlugs:   genreSlugs,
		Type:         typ,
		Status:       status,
		Access:       access,
		Sort:         sortBy,
		Cursor:       cursor,
		Tag:          tag,
		IncludeAdult: includeAdult,
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	series, err := h.seriesSvc.GetByIDs(r.Context(), result.IDs)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	byID := map[string]services.Series{}
	for _, st := range series {
		byID[st.ID] = st
	}

	// Filtrar por acesso solicitado (se não informou, mostra todas as séries publicadas)
	accessFilter := access

	ordered := make([]searchSeriesResult, 0, len(result.IDs))
	total := 0
	for _, id := range result.IDs {
		st, ok := byID[id]
		if !ok {
			continue
		}
		// Respeita o filtro de acesso solicitado (vazio = mostra todos os acessos)
		if accessFilter != "" && st.Access != accessFilter {
			continue
		}
		if st.PublicationStatus != "published" {
			continue
		}
		total++
		coverURL := ""
		if st.CoverStorageKey != "" && h.imgBuilder != nil {
			coverURL, _ = h.imgBuilder.Build(r.Context(), ports.Page{StorageKey: st.CoverStorageKey}, "medium")
		}
		ordered = append(ordered, searchSeriesResult{
			ID:       st.ID,
			Title:    st.Title,
			Slug:     st.Slug,
			Synopsis: st.Synopsis,
			Access:   st.Access,
			GroupID:  groupIDPtr(st.GroupID),
			Rank:     total,
			Chapters: st.ChapterCount,
			Type:     st.Type,
			Status:   st.Status,
			Rating:   st.RatingAvg,
			CoverURL: coverURL,
			Tags:     st.Tags,
		})
	}

	sort.SliceStable(ordered, func(i, j int) bool {
		return ordered[i].Rank < ordered[j].Rank
	})

	// Usar next_cursor do serviço (já é RFC3339 timestamp)
	nextCursor := result.NextCursor

	writeJSON(w, http.StatusOK, map[string]any{
		"query":       q,
		"limit":       limit,
		"offset":      offset,
		"total":       result.Total, // Total real do COUNT(*), não da página
		"next_cursor": nextCursor,
		"results":     ordered,
	})
}

func groupIDPtr(v string) *string {
	if v == "" {
		return nil
	}
	return &v
}

func isValidSlug(s string) bool {
	if len(s) == 0 || len(s) > 64 {
		return false
	}
	for _, r := range s {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

var _ = json.Marshal
var _ = sort.Slice
