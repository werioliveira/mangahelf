package config

import (
	"fmt"
	"net/url"
	"os"
	"strings"
	"time"
)

type Config struct {
	Env              string
	Port             string
	DatabaseURL      string
	DataDir          string
	StorageDriver    string
	SearchDriver     string
	ImagePipeline    string
	CacheDriver      string
	AuthDriver       string
	PaymentsDriver           string
	MercadoPagoAccessToken  string
	AsaasApiKey            string
	SessionSecret    string
	VIPURLTTLMin     int
	S3Endpoint       string
	S3Region         string
	S3Bucket         string
	S3AccessKey      string
	S3SecretKey      string
	S3ForcePathStyle bool
	S3PublicBaseURL  string
	StagingPrefix    string
	StagingTTL       time.Duration
	EnableWorker     bool
	// UploadPipelineEnabled liga o novo fluxo de upload (Etapa 10, flag de reversao).
	// Quando false, a API nao enfileira novos jobs (responde 503 nas rotas de escrita
	// de /admin/batches) e o worker pausa o consumo, sem perder dados ja persistidos.
	UploadPipelineEnabled  bool
	ImgproxyBaseURL        string
	ImgproxyKey            string
	ImgproxySalt           string
	MeilisearchURL         string
	MeilisearchAPIKey      string
	PUBLICURL              string
	CookieSecure           string
	AllowInsecureHTTP      bool
	SessionAbsoluteTTL     time.Duration
	SessionIdleTTL         time.Duration
	MaxSessionsPerUser     int
	TrustedProxies         []string
	ClientIPHeader         string
	APIInternalURL         string
	APIPublicBaseURL       string
	SetupTokenTTL          time.Duration
	BootstrapOwnerEmail    string
	BootstrapOwnerPassword string
	AuthHMACKey            string
	// OIDC / OAuth2 providers
	OIDCGoogleClientID     string
	OIDCGoogleClientSecret string
	OIDCGitHubClientID     string
	OIDCGitHubClientSecret string
	ReadTimeout            time.Duration
	WriteTimeout           time.Duration
	IdleTimeout            time.Duration
	AutoMigrate            bool
}

var required = []string{
	"SEARCH_DRIVER", "IMAGE_PIPELINE", "STORAGE_DRIVER",
	"CACHE_DRIVER", "AUTH_DRIVER",
	"PUBLIC_URL",
}

func build() *Config {
	loadDotEnv()
	cfg := &Config{
		Env:                    getenv("APP_ENV", "development"),
		Port:                   getenv("PORT", "8080"),
		DatabaseURL:            getenv("DATABASE_URL", ""),
		DataDir:                getenv("DATA_DIR", "./data"),
		StorageDriver:          getenv("STORAGE_DRIVER", "s3"),
		SearchDriver:           getenv("SEARCH_DRIVER", "postgres"),
		ImagePipeline:          getenv("IMAGE_PIPELINE", "imgproxy"),
		CacheDriver:            getenv("CACHE_DRIVER", "memory"),
		AuthDriver:             getenv("AUTH_DRIVER", "builtin"),
		PaymentsDriver:         getenv("PAYMENTS_DRIVER", "none"),
		MercadoPagoAccessToken: getenv("MERCADOPAGO_ACCESS_TOKEN", ""),
		AsaasApiKey:            getenv("ASAAS_API_KEY", ""),
		SessionSecret:       getenv("SESSION_SECRET", ""),
		VIPURLTTLMin:           mustAtoi(getenv("VIP_URL_TTL_MIN", "10")),
		S3Endpoint:             getenv("S3_ENDPOINT", ""),
		S3Region:               getenv("S3_REGION", "auto"),
		S3Bucket:               getenv("S3_BUCKET", ""),
		S3AccessKey:            getenv("S3_ACCESS_KEY", ""),
		S3SecretKey:            getenv("S3_SECRET_KEY", ""),
		S3ForcePathStyle:       getenv("S3_FORCE_PATH_STYLE", "true") == "true",
		S3PublicBaseURL:        getenv("S3_PUBLIC_BASE_URL", ""),
		StagingPrefix:          getenv("STAGING_PREFIX", "staging/"),
		StagingTTL:             mustDuration(getenv("STAGING_TTL", "72h")),
		EnableWorker:           getenv("ENABLE_WORKER", "false") == "true" || getenv("ENABLE_WORKER", "") == "1",
		UploadPipelineEnabled:  getenv("UPLOAD_PIPELINE_ENABLED", "true") == "true" || getenv("UPLOAD_PIPELINE_ENABLED", "") == "1",
		ImgproxyBaseURL:        getenv("IMGPROXY_BASE_URL", ""),
		ImgproxyKey:            getenv("IMGPROXY_KEY", ""),
		ImgproxySalt:           getenv("IMGPROXY_SALT", ""),
		MeilisearchURL:         getenv("MEILISEARCH_URL", ""),
		MeilisearchAPIKey:      getenv("MEILISEARCH_API_KEY", ""),
		PUBLICURL:              getenv("PUBLIC_URL", ""),
		CookieSecure:           getenv("COOKIE_SECURE", "auto"),
		AllowInsecureHTTP:      getenv("ALLOW_INSECURE_HTTP", "false") == "true",
		SessionAbsoluteTTL:     mustDuration(getenv("SESSION_ABSOLUTE_TTL", "720h")),
		SessionIdleTTL:         mustDuration(getenv("SESSION_IDLE_TTL", "168h")),
		MaxSessionsPerUser:     mustAtoi(getenv("MAX_SESSIONS_PER_USER", "10")),
		TrustedProxies:         splitEnv("TRUSTED_PROXIES", "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,::1/128,fc00::/7"),
		ClientIPHeader:         getenv("CLIENT_IP_HEADER", "X-Forwarded-For"),
		APIInternalURL:         getenv("API_INTERNAL_URL", "http://api:8080"),
		APIPublicBaseURL:       getenv("API_PUBLIC_BASE_URL", "http://localhost:8080"),
		SetupTokenTTL:          mustDuration(getenv("SETUP_TOKEN_TTL", "24h")),
		BootstrapOwnerEmail:    getenv("BOOTSTRAP_OWNER_EMAIL", ""),
		BootstrapOwnerPassword: getenv("BOOTSTRAP_OWNER_PASSWORD", ""),
		AuthHMACKey:            getenv("AUTH_HMAC_KEY", ""),
		// OIDC / OAuth2 providers
		OIDCGoogleClientID:     getenv("OIDC_GOOGLE_CLIENT_ID", ""),
		OIDCGoogleClientSecret: getenv("OIDC_GOOGLE_CLIENT_SECRET", ""),
		OIDCGitHubClientID:     getenv("OIDC_GITHUB_CLIENT_ID", ""),
		OIDCGitHubClientSecret: getenv("OIDC_GITHUB_CLIENT_SECRET", ""),
		ReadTimeout:            15 * time.Second,
		WriteTimeout:           15 * time.Second,
		IdleTimeout:            60 * time.Second,
		AutoMigrate:            getenv("AUTO_MIGRATE", "true") == "true",
	}
	return cfg
}

func Load() (*Config, error) {
	cfg := build()
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

// LoadWorker carrega a configuração para o worker/reaper, que não usam
// SEARCH_DRIVER, IMAGE_PIPELINE, AUTH_DRIVER nem PUBLIC_URL.
func LoadWorker() (*Config, error) {
	cfg := build()
	if err := cfg.validateWorker(); err != nil {
		return nil, err
	}
	return cfg, nil
}

func (c *Config) validateWorker() error {
	validDrivers := map[string][]string{
		"STORAGE_DRIVER": {"local", "s3"},
		"CACHE_DRIVER":   {"memory", "redis"},
	}
	for k, allowed := range validDrivers {
		v := os.Getenv(k)
		if v == "" {
			return fmt.Errorf("config: variavel obrigatoria nao definida: %s", k)
		}
		if !contains(allowed, v) {
			return fmt.Errorf("config: %s=%q invalido (opcoes: %v)", k, v, allowed)
		}
	}
	if c.StorageDriver == "s3" && c.S3Bucket == "" {
		return fmt.Errorf("config: S3_BUCKET e obrigatorio quando STORAGE_DRIVER=s3")
	}
	return nil
}

// loadDotEnv carrega variáveis de um arquivo .env no diretório atual quando
// existir, sem sobrescrever variáveis já definidas no ambiente.
func loadDotEnv() {
	data, err := os.ReadFile(".env")
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		eq := strings.Index(line, "=")
		if eq <= 0 {
			continue
		}
		key := strings.TrimSpace(line[:eq])
		val := strings.TrimSpace(line[eq+1:])
		if len(val) >= 2 && (val[0] == '"' && val[len(val)-1] == '"' || val[0] == '\'' && val[len(val)-1] == '\'') {
			val = val[1 : len(val)-1]
		}
		if _, ok := os.LookupEnv(key); !ok {
			_ = os.Setenv(key, val)
		}
	}
}

func (c *Config) validate() error {
	for _, k := range required {
		if os.Getenv(k) == "" {
			return fmt.Errorf("config: variavel obrigatoria nao definida: %s", k)
		}
	}
	validDrivers := map[string][]string{
		"SEARCH_DRIVER":  {"postgres", "meilisearch"},
		"IMAGE_PIPELINE": {"imgproxy", "static", "direct"},
		"STORAGE_DRIVER": {"local", "s3"},
		"CACHE_DRIVER":   {"memory", "redis"},
		"AUTH_DRIVER":    {"builtin", "oidc"},
	}
	for k, allowed := range validDrivers {
		v := os.Getenv(k)
		if !contains(allowed, v) {
			return fmt.Errorf("config: %s=%q invalido (opcoes: %v)", k, v, allowed)
		}
	}
	if c.StorageDriver == "s3" && c.S3Bucket == "" {
		return fmt.Errorf("config: S3_BUCKET e obrigatorio quando STORAGE_DRIVER=s3")
	}
	if c.AuthDriver == "builtin" && c.SessionSecret == "" {
		return fmt.Errorf("config: SESSION_SECRET e obrigatorio quando AUTH_DRIVER=builtin")
	}

	// ADR-01/02: PUBLIC_URL obrigatoria e valida
	if c.PUBLICURL == "" {
		return fmt.Errorf("config: PUBLIC_URL e obrigatoria")
	}
	u, err := url.Parse(c.PUBLICURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return fmt.Errorf("config: PUBLIC_URL invalida: %q", c.PUBLICURL)
	}

	// ADR-02: http fora de localhost em producao falha sem ALLOW_INSECURE_HTTP
	if u.Scheme == "http" && c.Env == "production" && !isLocalhost(u.Hostname()) && !c.AllowInsecureHTTP {
		return fmt.Errorf("config: PUBLIC_URL=http em producao nao e permitido sem ALLOW_INSECURE_HTTP=true")
	}

	// Cookie secure validacao
	switch c.CookieSecure {
	case "auto", "true", "false":
	default:
		return fmt.Errorf("config: COOKIE_SECURE invalido %q (opcoes: auto|true|false)", c.CookieSecure)
	}

	return nil
}

func isLocalhost(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// CookieSecure returns whether the session cookie should set the Secure flag,
// per ADR-02: auto derives from PUBLIC_URL scheme, true/false force it.
func (c *Config) CookieSecureBool() bool {
	if c.CookieSecure == "true" {
		return true
	}
	if c.CookieSecure == "false" {
		return false
	}
	return strings.HasPrefix(c.PUBLICURL, "https://")
}

// CookieName returns the session cookie name per ADR-02:
// __Host-ms_session when Secure, ms_session otherwise.
func (c *Config) CookieName() string {
	if c.CookieSecureBool() {
		return "__Host-ms_session"
	}
	return "ms_session"
}

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func mustDuration(s string) time.Duration {
	d, err := time.ParseDuration(s)
	if err != nil {
		panic(fmt.Sprintf("config: duracao invalida %q: %v", s, err))
	}
	return d
}

func splitEnv(k, def string) []string {
	v := getenv(k, def)
	if v == "" {
		return nil
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func mustAtoi(s string) int {
	var n int
	fmt.Sscanf(s, "%d", &n)
	return n
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
