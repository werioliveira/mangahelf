package httpapi

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/services"
)

func TestRatingHandlerRoutes(t *testing.T) {
	db := requireDBRating(t)
	ctx := context.Background()

	userID := ensureUserRating(ctx, db, t)
	seriesID := insertSeriesRating(ctx, db, t, "rating-handler-series")

	ratingSvc := services.NewRatingService(db)
	seriesSvc := services.NewSeriesService(db, nil, nil, "public")
	authSvc := services.NewAuthService(db, nil)
	handler := NewRatingHandler(ratingSvc, seriesSvc, authSvc)

	postRating := func(path, bodyStr, sid, uid string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(bodyStr))
		req.Header.Set("Content-Type", "application/json")
		if uid != "" {
			req = req.WithContext(auth.WithPrincipal(req.Context(), &auth.Principal{UserID: uuid.MustParse(uid)}))
		}
		req = withSeriesID(req, sid)
		w := httptest.NewRecorder()
		handler.rateSeries(w, req)
		return w
	}

	getRating := func(path, sid string, uid string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if uid != "" {
			req = req.WithContext(auth.WithPrincipal(req.Context(), &auth.Principal{UserID: uuid.MustParse(uid)}))
		}
		req = withSeriesID(req, sid)
		w := httptest.NewRecorder()
		handler.getSeriesRating(w, req)
		return w
	}

	postPath := "/series/" + seriesID + "/rating"

	t.Run("POST autenticado cria voto", func(t *testing.T) {
		w := postRating(postPath, `{"rating": 5}`, seriesID, userID)
		if w.Code != http.StatusNoContent {
			t.Fatalf("esperado 204, obteve %d", w.Code)
		}
	})

	t.Run("GET retorna agregacao com user_rating", func(t *testing.T) {
		w := getRating("/series/"+seriesID+"/rating", seriesID, userID)
		if w.Code != http.StatusOK {
			t.Fatalf("esperado 200, obteve %d", w.Code)
		}
		var resp map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("resposta invalida: %v", err)
		}
		if resp["rating_avg"] != 5.0 {
			t.Fatalf("esperado rating_avg 5, obteve %v", resp["rating_avg"])
		}
		if resp["rating_count"] != 1 {
			t.Fatalf("esperado rating_count 1, obteve %v", resp["rating_count"])
		}
		if resp["user_rating"] != 5 {
			t.Fatalf("esperado user_rating 5, obteve %v", resp["user_rating"])
		}
	})

	t.Run("POST sem autenticacao retorna 401", func(t *testing.T) {
		w := postRating(postPath, `{"rating": 3}`, seriesID, "")
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("esperado 401, obteve %d", w.Code)
		}
	})

	t.Run("POST rating invalido retorna 400", func(t *testing.T) {
		w := postRating(postPath, `{"rating": 9}`, seriesID, userID)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("esperado 400, obteve %d", w.Code)
		}
	})

	t.Run("POST upsert altera voto existente", func(t *testing.T) {
		w := postRating(postPath, `{"rating": 2}`, seriesID, userID)
		if w.Code != http.StatusNoContent {
			t.Fatalf("esperado 204, obteve %d", w.Code)
		}
	})

	t.Run("GET agregacao apos upsert", func(t *testing.T) {
		w := getRating("/series/"+seriesID+"/rating", seriesID, userID)
		if w.Code != http.StatusOK {
			t.Fatalf("esperado 200, obteve %d", w.Code)
		}
		var resp map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("resposta invalida: %v", err)
		}
		if resp["rating_avg"] != 2.0 {
			t.Fatalf("esperado rating_avg 2 apos upsert, obteve %v", resp["rating_avg"])
		}
		if resp["user_rating"] != 2 {
			t.Fatalf("esperado user_rating 2 apos upsert, obteve %v", resp["user_rating"])
		}
	})

	t.Run("GET serie inexistente retorna erro", func(t *testing.T) {
		fakeID := uuid.New().String()
		w := getRating("/series/"+fakeID+"/rating", fakeID, userID)
		if w.Code != http.StatusInternalServerError {
			t.Fatalf("esperado 500 para serie inexistente, obteve %d", w.Code)
		}
	})

	t.Run("anti-escalation: voto atribuido ao usuario da sessao nao ao body", func(t *testing.T) {
		outroUser := ensureUserRating(ctx, db, t)
		w := postRating(postPath, `{"rating": 4}`, seriesID, userID)
		if w.Code != http.StatusNoContent {
			t.Fatalf("esperado 204, obteve %d", w.Code)
		}
		w2 := getRating("/series/"+seriesID+"/rating", seriesID, outroUser)
		var resp map[string]any
		json.Unmarshal(w2.Body.Bytes(), &resp)
		if resp["user_rating"] != nil {
			t.Fatalf("usuario nao sessao nao deveria ter user_rating, obteve %v", resp["user_rating"])
		}
		w3 := getRating("/series/"+seriesID+"/rating", seriesID, userID)
		var resp3 map[string]any
		json.Unmarshal(w3.Body.Bytes(), &resp3)
		if resp3["user_rating"] != 4 {
			t.Fatalf("esperado user_rating 4 para usuario da sessao, obteve %v", resp3["user_rating"])
		}
	})
}

func requireDBRating(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("MANGASHELF_TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("MANGASHELF_TEST_DATABASE_URL ou DATABASE_URL nao definida")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Skip("nao foi possivel abrir banco de teste: " + err.Error())
	}
	if err := db.PingContext(context.Background()); err != nil {
		t.Skip("banco de teste nao disponivel: " + err.Error())
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func ensureUserRating(ctx context.Context, db *sql.DB, t *testing.T) string {
	t.Helper()
	email := "test_" + randSuffixRating() + "@example.com"
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO users (email, username, name, password_hash, status, email_verified_at) VALUES ($1,$2,$3,'x','active', now()) RETURNING id`, email, email, email).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir usuario: %v", err)
	}
	return id
}

func insertSeriesRating(ctx context.Context, db *sql.DB, t *testing.T, slug string) string {
	t.Helper()
	groupID := ensureGroupRating(ctx, db, t)
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO series (title, slug, type, status, demography, original_language, access, group_id) VALUES ($1,$2,'manga','ongoing','unspecified','ja','public',$3) RETURNING id`, "Serie "+slug, slug, groupID).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir serie: %v", err)
	}
	return id
}

func ensureGroupRating(ctx context.Context, db *sql.DB, t *testing.T) string {
	t.Helper()
	slug := "grp_" + randSuffixRating()
	var id string
	err := db.QueryRowContext(ctx, `INSERT INTO groups (name, slug) VALUES ($1,$2) RETURNING id`, "Grupo "+slug, slug).Scan(&id)
	if err != nil {
		t.Fatalf("nao foi possivel inserir grupo: %v", err)
	}
	return id
}

func randSuffixRating() string {
	return strconv.FormatInt(time.Now().UnixNano(), 36)
}

func withSeriesID(req *http.Request, id string) *http.Request {
	routeCtx := chi.NewRouteContext()
	routeCtx.URLParams.Add("id", id)
	return req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx))
}
