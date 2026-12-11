package httpapi

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type FavoritesHandler struct {
	favSvc    *services.FavoriteService
	seriesSvc *services.SeriesService
	authSvc   *services.AuthService
}

func NewFavoritesHandler(favSvc *services.FavoriteService, seriesSvc *services.SeriesService, authSvc *services.AuthService) *FavoritesHandler {
	return &FavoritesHandler{favSvc: favSvc, seriesSvc: seriesSvc, authSvc: authSvc}
}

func (h *FavoritesHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/favorites", authz.Authenticated(), h.listFavorites)
	r.HandlePolicy(http.MethodPost, "/favorites", authz.Authenticated(), h.addFavorite)
	r.HandlePolicy(http.MethodDelete, "/favorites/{series_id}", authz.Authenticated(), h.removeFavorite)
}

func (h *FavoritesHandler) userIDFromSession(r *http.Request) (string, bool) {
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

type addFavoriteRequest struct {
	SeriesID string `json:"series_id"`
}

func (h *FavoritesHandler) listFavorites(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}

	limit, cursor, paged, valid := paginationParams(r)
	if !valid {
		http.Error(w, "limit invalido", http.StatusBadRequest)
		return
	}
	if paged {
		ids, nextCursor, err := h.favSvc.ListSeriesIDsPaged(r.Context(), userID, cursor, limit)
		if err != nil {
			if errors.Is(err, services.ErrInvalidCursor) {
				http.Error(w, "cursor invalido", http.StatusBadRequest)
				return
			}
			http.Error(w, "erro ao listar favoritos", http.StatusInternalServerError)
			return
		}
		series, err := h.seriesSvc.GetByIDs(r.Context(), ids)
		if err != nil {
			http.Error(w, "erro ao buscar series", http.StatusInternalServerError)
			return
		}
		// GetByIDs ordena por created_at da série; restaurar a ordem dos favoritos.
		byID := make(map[string]services.Series, len(series))
		for _, s := range series {
			byID[s.ID] = s
		}
		items := make([]services.Series, 0, len(ids))
		for _, id := range ids {
			if s, found := byID[id]; found {
				items = append(items, s)
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"items": items, "next_cursor": nextCursor})
		return
	}

	ids, err := h.favSvc.ListSeriesIDs(r.Context(), userID)
	if err != nil {
		http.Error(w, "erro ao listar favoritos", http.StatusInternalServerError)
		return
	}
	series, err := h.seriesSvc.GetByIDs(r.Context(), ids)
	if err != nil {
		http.Error(w, "erro ao buscar series", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, series)
}

func (h *FavoritesHandler) addFavorite(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.userIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	var in addFavoriteRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.SeriesID == "" {
		http.Error(w, "series_id e obrigatorio", http.StatusBadRequest)
		return
	}
	if err := h.favSvc.Add(r.Context(), userID, in.SeriesID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "serie ou usuario nao encontrado", http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *FavoritesHandler) removeFavorite(w http.ResponseWriter, r *http.Request) {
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
	if err := h.favSvc.Remove(r.Context(), userID, seriesID); err != nil {
		http.Error(w, "erro ao remover favorito", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
