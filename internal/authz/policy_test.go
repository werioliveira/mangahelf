package authz

import (
	"context"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/mangashelf/mangashelf/internal/auth"
)

func TestRouterRegistersPolicies(t *testing.T) {
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, "postgres://mangashelf:mangashelf@localhost:5432/mangashelf?sslmode=disable")
	if err != nil {
		t.Fatalf("failed to connect to db: %v", err)
	}
	defer pool.Close()

	authCfg := auth.DefaultConfig()
	authCfg.AllowedOrigins = map[string]struct{}{"http://localhost:8080": {}}

	authzResolver := NewResolver(pool)
	authzRouter := NewRouter(authzResolver, authCfg.MFAWindow)

	// Register some test routes
	authzRouter.HandlePolicy("GET", "/test/public", Public(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy("POST", "/test/auth", Authenticated(), func(w http.ResponseWriter, r *http.Request) {})
	authzRouter.HandlePolicy("GET", "/test/perm", Require(SeriesView, GlobalScopeFn()), func(w http.ResponseWriter, r *http.Request) {})

	registry := authzRouter.Registry()
	if len(registry) != 3 {
		t.Fatalf("expected 3 routes, got %d", len(registry))
	}

	for route, pol := range registry {
		if pol.Kind != KindPublic && pol.Kind != KindAuthenticated && pol.Kind != KindPermission {
			t.Errorf("route %s has invalid policy kind: %v", route, pol.Kind)
		}
	}
}

func TestGlobalScopeFn(t *testing.T) {
	fn := GlobalScopeFn()
	if fn == nil {
		t.Fatal("GlobalScopeFn returned nil")
	}
	scope, err := fn(nil)
	if err != nil {
		t.Fatalf("GlobalScopeFn returned error: %v", err)
	}
	if scope.Kind != Global {
		t.Errorf("expected Global scope, got %v", scope.Kind)
	}
}