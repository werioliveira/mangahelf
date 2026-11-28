package httpapi

import (
	"encoding/json"
	"net/http"
	"sort"
	"strconv"

	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type SearchHandler struct {
	searchSvc *services.SearchService
	seriesSvc *services.SeriesService
}

func NewSearchHandler(searchSvc *services.SearchService, seriesSvc *services.SeriesService) *SearchHandler {
	return &SearchHandler{searchSvc: searchSvc, seriesSvc: seriesSvc}
}

func (h *SearchHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/search", authz.Public(), h.search)
}

type searchSeriesResult struct {
	ID          string  `json:"id"`
	Title       string  `json:"title"`
	Slug        string  `json:"slug"`
	Synopsis    string  `json:"synopsis"`
	Access      string  `json:"access"`
	GroupID     *string `json:"group_id"`
	Rank        int     `json:"rank"`
	Chapters    int     `json:"chapters"`
}

func (h *SearchHandler) search(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	if q == "" {
		http.Error(w, "query 'q' é obrigatória", http.StatusBadRequest)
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

	result, err := h.searchSvc.Search(r.Context(), services.SearchInput{
		Query:       q,
		Limit:       limit,
		Offset:      offset,
		PublicOnly:  publicOnly,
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

	ordered := make([]searchSeriesResult, 0, len(result.IDs))
	total := 0
	for _, id := range result.IDs {
		st, ok := byID[id]
		if !ok {
			continue
		}
		// Endpoint público: expõe apenas séries públicas e publicadas.
		if st.Access != "public" || st.PublicationStatus != "published" {
			continue
		}
		total++
		ordered = append(ordered, searchSeriesResult{
			ID:       st.ID,
			Title:    st.Title,
			Slug:     st.Slug,
			Synopsis: st.Synopsis,
			Access:   st.Access,
			GroupID:  groupIDPtr(st.GroupID),
			Rank:     total,
			Chapters: 0,
		})
	}

	sort.SliceStable(ordered, func(i, j int) bool {
		return ordered[i].Rank < ordered[j].Rank
	})

	writeJSON(w, http.StatusOK, map[string]any{
		"query":  q,
		"limit":  limit,
		"offset": offset,
		"total":  total,
		"results": ordered,
	})
}

func groupIDPtr(v string) *string {
	if v == "" {
		return nil
	}
	return &v
}

var _ = json.Marshal
var _ = sort.Slice
