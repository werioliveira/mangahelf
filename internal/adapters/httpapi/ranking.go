package httpapi

import (
	"net/http"
	"strconv"

	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type RankingHandler struct {
	rankingSvc *services.RankingService
}

func NewRankingHandler(rankingSvc *services.RankingService) *RankingHandler {
	return &RankingHandler{rankingSvc: rankingSvc}
}

func (h *RankingHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/ranking", authz.Public(), h.ranking)
}

func (h *RankingHandler) ranking(w http.ResponseWriter, r *http.Request) {
	period := r.URL.Query().Get("period")
	if period == "" {
		period = "weekly"
	}
	limit := 50
	if v := r.URL.Query().Get("limit"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			limit = n
		}
	}

	includeAdult := false
	if c, err := r.Cookie("include_adult"); err == nil && c.Value == "true" {
		includeAdult = true
	}

	list, err := h.rankingSvc.Ranking(r.Context(), period, limit, includeAdult)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if list == nil {
		list = []services.RankedSeries{}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"period":  period,
		"total":   len(list),
		"results": list,
	})
}
