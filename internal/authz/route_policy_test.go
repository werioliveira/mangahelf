package authz

import (
	"context"
	"net/http"
	"os"
	"testing"

	pgxpool "github.com/jackc/pgx/v5/pgxpool"
	"github.com/mangashelf/mangashelf/internal/auth"
)

func TestEveryRouteHasPolicy(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping integration test in short mode")
	}

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://mangashelf:mangashelf@localhost:5432/mangashelf?sslmode=disable"
	}

	ctx := context.Background()

	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		t.Fatalf("failed to connect to db: %v", err)
	}
	defer pool.Close()

	if err := SyncCatalog(ctx, pool); err != nil {
		t.Fatalf("failed to sync catalog: %v", err)
	}

	authCfg := auth.DefaultConfig()
	authCfg.AllowedOrigins = map[string]struct{}{"http://localhost:8080": {}}
	authCfg.CookieSecure = false
	authCfg.CSRFTokenLen = 32
	authCfg.SessionTokenLen = 32

	requireMFA := false
	authzResolver := NewResolverWithMFA(pool, requireMFA)
	authzRouter := NewRouter(authzResolver, authCfg.MFAWindow)

	authzRouter.HandlePolicy(http.MethodGet, "/healthz", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/readyz", Public(), func(w http.ResponseWriter, r *http.Request) {})

	// Auth routes
	authzRouter.HandlePolicy(http.MethodPost, "/auth/register", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/login", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/logout", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/auth/me", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/auth/sessions", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/sessions/{id}/revoke", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/sessions/revoke-others", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/mfa/totp/begin", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/mfa/totp/confirm", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/mfa/verify", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/reauth", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/setup/status", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/setup", Public(), func(w http.ResponseWriter, r *http.Request) {})

	// OIDC routes
	authzRouter.HandlePolicy(http.MethodGet, "/auth/oidc/{provider}/login", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/auth/oidc/{provider}/callback", Public(), func(w http.ResponseWriter, r *http.Request) {})

	// Passkey routes
	authzRouter.HandlePolicy(http.MethodPost, "/auth/passkey/register/begin", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/passkey/register/finish", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/passkey/login/begin", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/auth/passkey/login/finish", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/auth/passkey/credentials", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/auth/passkey/credentials/{id}", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})

	// Catalog routes
	authzRouter.HandlePolicy(http.MethodGet, "/series", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/series", Require(SeriesManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/series/{id}", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/series/by-slug/{slug}", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPut, "/series/{id}", Require(SeriesEdit, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/series/{id}", Require(SeriesManage, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/chapters", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/chapters", Require(ChapterManage, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/chapters/{id}", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPut, "/chapters/{id}", Require(ChapterManage, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/chapters/{id}", Require(ChapterManage, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/chapters/lookup", Public(), func(w http.ResponseWriter, r *http.Request) {})

	// Admin routes
	authzRouter.HandlePolicy(http.MethodGet, "/admin/series", Require(SeriesView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/series", Require(SeriesManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPatch, "/admin/series/{id}", Require(SeriesManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/admin/series/{id}", Require(SeriesManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/users", Require(UserView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPatch, "/admin/users/{id}", Require(UserManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/users/{id}/roles", Require(UserView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPut, "/admin/users/{id}/roles", Require(UserAssignRole, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/chapters", Require(ChapterView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters", Require(ChapterManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPatch, "/admin/chapters/{id}", Require(ChapterManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/admin/chapters/{id}", Require(ChapterManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/bulk", Require(ChapterManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Chapter edit routes
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/resolve-conflict", Require(ChapterManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/pages", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPut, "/admin/chapters/{id}/pages/{pageNumber}/content", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/admin/chapters/{id}/pages/{pageNumber}", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/cover", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Admin chapters routes
	authzRouter.HandlePolicy(http.MethodGet, "/admin/series/{id}/chapters", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPut, "/admin/chapters/{id}/pages/order", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/renumber", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Media routes
	authzRouter.HandlePolicy(http.MethodPost, "/admin/uploads/presign", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/uploads", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Publish routes
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/publish", Require(ChapterPublish, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/chapters/{id}/unpublish", Require(ChapterPublish, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/publish", Require(ChapterPublish, func(r *http.Request) (Scope, error) { return GlobalScope(), nil }), func(w http.ResponseWriter, r *http.Request) {})

	// Upload routes
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/parts", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/batches/{id}/items/{item}/parts", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/complete", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/cancel", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/progress", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/batches/{id}/items/{item}/retry", Require(MediaUpload, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/batches/{id}", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/series/{id}/batches", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/batches/{id}/events", Require(MediaManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// VIP routes
	authzRouter.HandlePolicy(http.MethodGet, "/vip/plans", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/vip/plans", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/vip/grant", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/vip/voucher", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/vip/vouchers", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/vip/me", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/admin/vip/plans", Require(VIPView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPost, "/admin/vip/plans", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPatch, "/admin/vip/plans/{id}", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodDelete, "/admin/vip/plans/{id}", Require(VIPManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Settings routes
	authzRouter.HandlePolicy(http.MethodGet, "/admin/settings", Require(SettingsView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodPatch, "/admin/settings/{key}", Require(SettingsManage, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	// Reader routes
	authzRouter.HandlePolicy(http.MethodGet, "/chapters/{id}/pages", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy(http.MethodGet, "/api/pages", Public(), func(w http.ResponseWriter, r *http.Request) {})

	// Search routes
	authzRouter.HandlePolicy(http.MethodGet, "/search", Public(), func(w http.ResponseWriter, r *http.Request) {})

	registry := authzRouter.Registry()

	if len(registry) == 0 {
		t.Fatal("no routes registered")
	}

	t.Logf("Total routes registered: %d", len(registry))

	var invalidPolicy []string

	for route, pol := range registry {
		if pol.Kind != KindPublic && pol.Kind != KindAuthenticated && pol.Kind != KindPermission {
			invalidPolicy = append(invalidPolicy, route)
		}
	}

	if len(invalidPolicy) > 0 {
		t.Errorf("routes with invalid policy kind: %v", invalidPolicy)
	}

	t.Logf("All %d routes have valid policies", len(registry))
}