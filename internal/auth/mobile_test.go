package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/alexedwards/scs/v2"
	"github.com/google/uuid"
)

func TestGenerateMobileToken(t *testing.T) {
	a, err := GenerateMobileToken()
	if err != nil {
		t.Fatal(err)
	}
	b, err := GenerateMobileToken()
	if err != nil {
		t.Fatal(err)
	}
	if !IsMobileToken(a) || !strings.HasPrefix(a, MobileTokenPrefix) {
		t.Fatalf("token sem prefixo %q: %q", MobileTokenPrefix, a)
	}
	if a == b {
		t.Fatal("dois tokens gerados iguais")
	}
	ha, hb := HashMobileToken(a), HashMobileToken(b)
	if len(ha) != 32 {
		t.Fatalf("hash len = %d, want 32", len(ha))
	}
	if !MobileTokenHashMatches(ha, HashMobileToken(a)) {
		t.Fatal("hash do mesmo token deve conferir")
	}
	if MobileTokenHashMatches(ha, hb) {
		t.Fatal("hashes de tokens distintos devem diferir")
	}
}

func TestBearerTokenParsing(t *testing.T) {
	tests := []struct {
		name   string
		header string
		url    string
		want   string
		ok     bool
	}{
		{name: "bearer valido", header: "Bearer msm_abc", url: "/", want: "msm_abc", ok: true},
		{name: "sem header", url: "/", want: "", ok: false},
		{name: "basic nao e bearer", header: "Basic abc", url: "/", want: "", ok: false},
		{name: "token na query ignorado", url: "/?token=msm_abc", want: "", ok: false},
		{name: "bearer vazio", header: "Bearer ", url: "/", want: "", ok: false},
		{name: "espaco extra no token", header: "Bearer msm_a b", url: "/", want: "", ok: false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, tc.url, nil)
			if tc.header != "" {
				r.Header.Set("Authorization", tc.header)
			}
			got, ok := BearerToken(r)
			if got != tc.want || ok != tc.ok {
				t.Fatalf("BearerToken() = (%q, %v), want (%q, %v)", got, ok, tc.want, tc.ok)
			}
		})
	}
}

func TestMobileSessionExpired(t *testing.T) {
	now := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	recent := now.Add(-time.Hour)
	oldSeen := now.Add(-31 * 24 * time.Hour)
	today := now.Add(-24 * time.Hour)

	if MobileSessionExpired(today, &recent, now) {
		t.Fatal("sessão recente não deve expirar")
	}
	if !MobileSessionExpired(now.Add(-91*24*time.Hour), &recent, now) {
		t.Fatal("teto absoluto de 90 dias deve expirar")
	}
	if !MobileSessionExpired(today, &oldSeen, now) {
		t.Fatal("inatividade de 30 dias deve expirar")
	}
	if MobileSessionExpired(now.Add(-40*24*time.Hour), nil, now) {
		t.Fatal("sem last_seen, só o teto absoluto conta")
	}
}

func TestAuthenticateRejectsBearerWithOrigin(t *testing.T) {
	sm := scs.New()
	mw := NewMiddleware(sm, DefaultConfig(), nil)
	called := false
	h := mw.Authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
	}))

	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Header.Set("Authorization", "Bearer msm_whatever")
	r.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
	if called {
		t.Fatal("next não deve ser chamado")
	}
}

func TestAuthenticateRejectsNonMobileBearer(t *testing.T) {
	sm := scs.New()
	mw := NewMiddleware(sm, DefaultConfig(), nil)
	h := mw.Authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("next não deve ser chamado para Bearer sem prefixo mobile")
	}))

	// Cookie de sessão web enviado como Bearer não tem prefixo msm_ -> 401 sem tocar o banco.
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Header.Set("Authorization", "Bearer some-web-session-token")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}

func TestAuthenticateIgnoresTokenInQuery(t *testing.T) {
	sm := scs.New()
	mw := NewMiddleware(sm, DefaultConfig(), nil)
	var principalOK bool
	h := sm.LoadAndSave(mw.Authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, principalOK = PrincipalFromContext(r.Context())
		w.WriteHeader(http.StatusOK)
	})))

	r := httptest.NewRequest(http.MethodGet, "/me?token=msm_abc", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (anônimo)", rec.Code)
	}
	if principalOK {
		t.Fatal("token na query não pode autenticar")
	}
}

func TestCSRFSkipsMobilePrincipal(t *testing.T) {
	sm := scs.New()
	h := CSRFMiddleware(DefaultConfig(), sm)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	r := httptest.NewRequest(http.MethodPost, "/me/favorites", strings.NewReader(`{}`))
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	r = r.WithContext(WithPrincipal(r.Context(), &Principal{
		UserID:     uuid.New(),
		SessionID:  uuid.New(),
		ClientType: ClientTypeMobile,
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, r)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (Bearer mobile dispensa CSRF)", rec.Code)
	}
}

func TestPrincipalIsMobileNilSafe(t *testing.T) {
	var p *Principal
	if p.IsMobile() {
		t.Fatal("principal nil não é mobile")
	}
	if (&Principal{ClientType: ClientTypeWeb}).IsMobile() {
		t.Fatal("principal web não é mobile")
	}
}
