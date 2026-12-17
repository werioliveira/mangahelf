package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/alexedwards/scs/v2"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	pgxpool "github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/lib/pq"
	"github.com/mangashelf/mangashelf/internal/adapters/cache/memory"
	"github.com/mangashelf/mangashelf/internal/adapters/httpapi"
	"github.com/mangashelf/mangashelf/internal/adapters/search/meilisearch"
	"github.com/mangashelf/mangashelf/internal/adapters/search/postgres"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/local"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/s3"
	"github.com/mangashelf/mangashelf/internal/audit"
	"github.com/mangashelf/mangashelf/internal/auth"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/payments"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/queue"
	"github.com/mangashelf/mangashelf/internal/services"
	"github.com/mangashelf/mangashelf/internal/services/oidc"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		slog.Error("config invalido", "err", err)
		os.Exit(1)
	}

	ctx := context.Background()

	var db *sql.DB
	var pool *pgxpool.Pool
	if cfg.DatabaseURL != "" {
		var openErr error
		db, openErr = sql.Open("postgres", cfg.DatabaseURL)
		if openErr != nil {
			slog.Error("falha ao abrir banco", "err", openErr)
			os.Exit(1)
		}
		defer db.Close()
		if err := db.PingContext(ctx); err != nil {
			slog.Error("falha ao pingar banco", "err", err)
			os.Exit(1)
		}
		slog.Info("banco conectado")

		pool, openErr = pgxpool.New(ctx, cfg.DatabaseURL)
		if openErr != nil {
			slog.Error("falha ao conectar pgxpool", "err", openErr)
			os.Exit(1)
		}
		defer pool.Close()

		if cfg.AutoMigrate {
			if err := runMigrations(ctx, pool); err != nil {
				slog.Error("falha ao executar migrations", "err", err)
				os.Exit(1)
			}
			slog.Info("migrations aplicadas")
		}

		if err := authz.SyncCatalog(ctx, pool); err != nil {
			slog.Error("falha ao sincronizar catalogo de permissoes", "err", err)
			os.Exit(1)
		}
		slog.Info("catalogo de permissoes sincronizado")
	}

	authCfg := auth.DefaultConfig()
	authCfg.SessionAbsoluteTTL = cfg.SessionAbsoluteTTL
	authCfg.SessionIdleTTL = cfg.SessionIdleTTL
	authCfg.CookieSecure = cfg.CookieSecureBool()
	authCfg.MaxSessionsPerUser = cfg.MaxSessionsPerUser
	authCfg.AllowedOrigins = buildAllowedOrigins(cfg)
	authCfg.TrustedProxies = parsePrefixes(cfg.TrustedProxies)
	authCfg.ClientIPHeader = cfg.ClientIPHeader
	authCfg.EncryptionKeys = loadEncryptionKeys()
	authCfg.CSRFTokenLen = 32
	authCfg.SessionTokenLen = 32
	authCfg.HMACKey = loadHMACKey()

	// RPID / RPOrigins para WebAuthn (passkeys), derivados de PUBLIC_URL (ADR-01).
	// O RPID eh o host sem porta; as origens sao a URL publica mais EXTRA_ORIGINS.
	pubURL, _ := url.Parse(cfg.PUBLICURL)
	authCfg.RPID = pubURL.Hostname()
	authCfg.RPOrigins = []string{pubURL.Scheme + "://" + pubURL.Host}
	for _, o := range splitEnv(os.Getenv("EXTRA_ORIGINS"), "") {
		authCfg.RPOrigins = append(authCfg.RPOrigins, o)
	}

	// ADR-10: setup de primeiro owner no boot
	if pool != nil {
		var userCount int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM users`).Scan(&userCount); err != nil {
			slog.Error("falha ao verificar usuarios existentes", "err", err)
			os.Exit(1)
		}
		if userCount == 0 {
			if cfg.BootstrapOwnerEmail != "" && cfg.BootstrapOwnerPassword != "" {
				passwordHash, err := services.HashPassword(cfg.BootstrapOwnerPassword)
				if err != nil {
					slog.Error("falha ao gerar hash da senha do owner bootstrap", "err", err)
					os.Exit(1)
				}
				var groupID uuid.UUID
				if err := pool.QueryRow(ctx,
					`INSERT INTO groups (name, slug) VALUES ($1, $2) RETURNING id`,
					"Padrao", "padrao",
				).Scan(&groupID); err != nil {
					slog.Error("falha ao criar grupo padrao", "err", err)
					os.Exit(1)
				}
				var userID uuid.UUID
				if err := pool.QueryRow(ctx,
					`INSERT INTO users (email, username, name, password_hash, status, email_verified_at)
					 VALUES ($1, $2, $3, $4, 'active', now()) RETURNING id`,
					cfg.BootstrapOwnerEmail, cfg.BootstrapOwnerEmail, cfg.BootstrapOwnerEmail, passwordHash,
				).Scan(&userID); err != nil {
					slog.Error("falha ao criar owner bootstrap", "err", err)
					os.Exit(1)
				}
				var adminRoleID uuid.UUID
				if err := pool.QueryRow(ctx, "SELECT id FROM roles WHERE name = 'admin'").Scan(&adminRoleID); err == nil {
					pool.Exec(ctx,
						`INSERT INTO group_members (group_id, user_id, role_id) VALUES ($1, $2, $3)`,
						groupID, userID, adminRoleID,
					)
					pool.Exec(ctx,
						`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
						userID, adminRoleID,
					)
				}
				slog.Warn("owner criado via BOOTSTRAP_OWNER_*; remova estas variaveis de ambiente apos o primeiro boot",
					"email", cfg.BootstrapOwnerEmail)
			} else {
				token := make([]byte, 32)
				if _, err := rand.Read(token); err != nil {
					slog.Error("falha ao gerar token de setup", "err", err)
					os.Exit(1)
				}
				tokenHex := hex.EncodeToString(token)
				tokenHash := sha256.Sum256(token)
				expiresAt := time.Now().UTC().Add(cfg.SetupTokenTTL)
				if _, err := pool.Exec(ctx,
					`INSERT INTO setup_tokens (token_hash, expires_at) VALUES ($1, $2)`,
					tokenHash[:], expiresAt,
				); err != nil {
					slog.Error("falha ao gravar token de setup", "err", err)
					os.Exit(1)
				}
				u, _ := url.Parse(cfg.PUBLICURL)
				setupURL := u.Scheme + "://" + u.Host + "/setup"
				slog.Warn("PRIMEIRO ACESSO: nenhum owner encontrado",
					"setup_url", setupURL,
					"setup_token", tokenHex,
					"expires_at", expiresAt,
					"msg", "acesse a URL acima e use o token para criar o primeiro owner",
				)
			}
		}
	}

	var storage ports.MultipartStorage
	switch cfg.StorageDriver {
	case "s3":
		st, err := s3.New(s3.S3Config{
			Endpoint:       cfg.S3Endpoint,
			Region:         cfg.S3Region,
			Bucket:         cfg.S3Bucket,
			AccessKey:      cfg.S3AccessKey,
			SecretKey:      cfg.S3SecretKey,
			ForcePathStyle: cfg.S3ForcePathStyle,
		})
		if err != nil {
			slog.Error("falha ao inicializar storage s3", "err", err)
			os.Exit(1)
		}
		storage = st
		slog.Info("storage s3 inicializado", "bucket", cfg.S3Bucket, "endpoint", cfg.S3Endpoint)
	case "local":
		storage = local.New(cfg.DataDir)
		slog.Info("storage local inicializado", "dir", cfg.DataDir)
	}

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Logger)
	r.Use(middleware.Timeout(60 * time.Second))
	r.Use(corsMiddleware(cfg))
	r.Use(securityHeadersMiddleware(cfg))
	r.Use(uploadPipelineMiddleware(cfg.UploadPipelineEnabled))
	r.Use(setupRequiredMiddleware(pool))

	sm := auth.NewSessionManager(pool, authCfg)
	r.Use(sm.LoadAndSave)

	authMiddleware := auth.NewMiddleware(sm, authCfg, auth.NewQueries(pool))
	r.Use(authMiddleware.Authenticate)
	r.Use(auth.CSRFMiddleware(authCfg, sm))
	r.Use(rateLimitMiddleware(authCfg, sm))

	var settingsSvc *services.SettingService
	if pool != nil {
		settingsSvc = services.NewSettingService(db)
	}

	// Load password_min_length from settings if available
	if settingsSvc != nil {
		if setting, ok, err := settingsSvc.Get(context.Background(), "password_min_length"); err == nil && ok {
			var n int
			if err := json.Unmarshal(setting.Value, &n); err == nil && n > 0 {
				authCfg.PasswordMinLength = n
			}
		}
	}

	requireMFA := cfg.Env != "development"
	if settingsSvc != nil {
		if v, ok, err := settingsSvc.GetBool(context.Background(), "mfa_required_for_staff"); err == nil && ok {
			requireMFA = v
		}
	}

	// Carrega defaults e limites de configuracoes de conteudo no startup.
	defaultSeriesAccess := "public"
	defaultChapterAccess := "public"
	maxChaptersPerSeries := 0
	if settingsSvc != nil {
		if v, ok, _ := settingsSvc.GetString(context.Background(), "default_series_access"); ok && v != "" {
			defaultSeriesAccess = v
		}
		if v, ok, _ := settingsSvc.GetString(context.Background(), "default_chapter_access"); ok && v != "" {
			defaultChapterAccess = v
		}
		if v, ok, err := settingsSvc.GetInt(context.Background(), "max_chapters_per_series"); err == nil && ok {
			maxChaptersPerSeries = v
		}
	}

	authzResolver := authz.NewResolverWithMFA(pool, requireMFA)
	authzRouter := authz.NewRouter(authzResolver, authCfg.MFAWindow)

	authzRouter.HandlePolicy(http.MethodGet, "/healthz", authz.Public(), func(w http.ResponseWriter, r *http.Request) {
		if pool != nil {
			if err := pool.Ping(r.Context()); err != nil {
				http.Error(w, "banco indisponivel", http.StatusServiceUnavailable)
				return
			}
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})

	authzRouter.HandlePolicy(http.MethodGet, "/readyz", authz.Public(), func(w http.ResponseWriter, r *http.Request) {
		checks := map[string]string{}
		ready := true

		dbCtx, dbCancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer dbCancel()
		if pool != nil {
			if err := pool.Ping(dbCtx); err != nil {
				checks["db"] = "down: " + err.Error()
				ready = false
			} else {
				checks["db"] = "ok"
			}
		} else {
			checks["db"] = "skipped"
		}

		stCtx, stCancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer stCancel()
		if storage != nil {
			if _, err := storage.List(stCtx, "staging/"); err != nil {
				checks["storage"] = "down: " + err.Error()
				ready = false
			} else {
				checks["storage"] = "ok"
			}
		} else {
			checks["storage"] = "skipped"
		}

		if cfg.EnableWorker && cfg.UploadPipelineEnabled {
			redisAddr := getRedisAddr(cfg)
			d := net.Dialer{Timeout: 2 * time.Second}
			conn, err := d.DialContext(r.Context(), "tcp", redisAddr)
			if err != nil {
				checks["redis"] = "down: " + err.Error()
				ready = false
			} else {
				_ = conn.Close()
				checks["redis"] = "ok"
			}
		} else {
			checks["redis"] = "skipped"
		}

		status := http.StatusOK
		state := "ready"
		if !ready {
			status = http.StatusServiceUnavailable
			state = "not_ready"
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": state,
			"checks": checks,
		})
	})

	if pool != nil {
		authSvc := services.NewAuthService(db, sm)
		authHandler := httpapi.NewAuthHandler(authSvc)
		authHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de auth registradas")

		cache := memory.New()
		seriesSvc := services.NewSeriesService(db, cache, storage, defaultSeriesAccess)
		chapterSvc := services.NewChapterService(db, cache, storage, defaultChapterAccess, maxChaptersPerSeries)
		contentTagSvc := services.NewContentTagService(db)
		genreSvc := services.NewGenreService(db)
		catalogHandler := httpapi.NewCatalogHandler(seriesSvc, chapterSvc, contentTagSvc, genreSvc)
		catalogHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de catalogo registradas")

		rankingSvc := services.NewRankingService(db, cache)
		rankingHandler := httpapi.NewRankingHandler(rankingSvc)
		rankingHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de ranking registradas")

		favSvc := services.NewFavoriteService(db)
		favoritesHandler := httpapi.NewFavoritesHandler(favSvc, seriesSvc, authSvc)
		favoritesHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de favoritos registradas")

		pageSvc := services.NewPageService(db)
		imageSvc := services.NewImageURLBuilder(cfg, settingsSvc)

		mediaSvc := services.NewMediaService(db, storage, cfg, authSvc, imageSvc)
		followSvc := services.NewFollowService(db)
		followsHandler := httpapi.NewSeriesFollowsHandler(followSvc, authSvc, mediaSvc)
		followsHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de series seguidas registradas")

		readingHistorySvc := services.NewReadingHistoryService(db)
		readingHistoryHandler := httpapi.NewReadingHistoryHandler(readingHistorySvc, authSvc)
		readingHistoryHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de historico de leitura registrada")

		readingStatsSvc := services.NewReadingStatsService(db)
		readingStatsHandler := httpapi.NewReadingStatsHandler(readingStatsSvc, authSvc, mediaSvc)
		readingStatsHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de estatisticas de leitura registradas")

		mediaHandler := httpapi.NewMediaHandler(mediaSvc, authSvc)
		mediaHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de upload registradas")

		accessSvc := services.NewAccessResolver(db).WithAuthz(authzResolver)
		readerHandler := httpapi.NewReaderHandler(pageSvc, imageSvc, authSvc, accessSvc, storage, rankingSvc)
		readerHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de leitor registradas")

		// Load vip settings from CMS settings, with defaults from migrations.
		vipTrialDays, vipEarlyAccessHours, vipMaxDevices := 7, 24, 2
		if settingsSvc != nil {
			loadVipIntSetting := func(key string, out *int) {
				if setting, ok, err := settingsSvc.Get(context.Background(), key); err == nil && ok {
					var n int
					if err := json.Unmarshal(setting.Value, &n); err == nil && n > 0 {
						*out = n
					}
				}
			}
			loadVipIntSetting("vip_trial_days", &vipTrialDays)
			loadVipIntSetting("vip_early_access_hours", &vipEarlyAccessHours)
			loadVipIntSetting("vip_max_devices", &vipMaxDevices)
		}

		vipSvc := services.NewVipService(db, vipTrialDays, vipEarlyAccessHours, vipMaxDevices)
		vipHandler := httpapi.NewVipHandler(vipSvc, authSvc)
		vipHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de vip registradas")

		var payProvider payments.Provider
		switch cfg.PaymentsDriver {
		case "", "none":
			payProvider = payments.NoneProvider{}
		case "mercadopago":
			payProvider = payments.MercadoPagoProvider{AccessToken: cfg.MercadoPagoAccessToken}
		case "asaas":
			payProvider = payments.AsaasProvider{APIKey: cfg.AsaasApiKey}
		default:
			slog.Warn("payments driver desconhecido, usando none", "driver", cfg.PaymentsDriver)
			payProvider = payments.NoneProvider{}
		}
		paymentSvc := services.NewPaymentService(db, payProvider)
		paymentHandler := httpapi.NewPaymentHandler(paymentSvc)
		paymentHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de pedidos vip registradas", "driver", payProvider.Name())

		settingsHandler := httpapi.NewSettingsHandler(settingsSvc, authSvc)
		settingsHandler.RegisterRoutes(authzRouter)
		authHandler.SetSettingsService(settingsSvc)
		r.Use(httpapi.MaintenanceMiddleware(settingsSvc))
		r.Use(httpapi.RegistrationMiddleware(settingsSvc))
		slog.Info("rotas de configuracoes registradas")

		webhookSvc := services.NewWebhookService(db)

		auditSvc := audit.NewService(pool)

		adminSvc := services.NewAdminService(db, auditSvc)
		adminHandler := httpapi.NewAdminHandler(adminSvc, authSvc, chapterSvc, seriesSvc, contentTagSvc, genreSvc, webhookSvc)
		adminHandler.SetSettingsService(settingsSvc)
		adminHandler.SetImageBuilder(imageSvc)
		adminHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de admin registradas")

		reportSvc := services.NewReportService(db)
		reportsHandler := httpapi.NewReportsHandler(reportSvc, authSvc)
		reportsHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de denuncias registradas")

		rssSvc := services.NewRSSService(db, cfg.PUBLICURL)
		rssHandler := httpapi.NewRSSHandler(rssSvc)
		rssHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de RSS registradas")

		webhookHandler := httpapi.NewWebhookHandler(webhookSvc)
		webhookHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de webhook registradas")

		publishHandler := httpapi.NewPublishHandler(chapterSvc, followSvc, webhookSvc, db)
		publishHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de publicacao registradas")

		chapterEditHandler := httpapi.NewChapterEditHandler(chapterSvc)
		chapterEditHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de edicao de capitulo registradas")

		chapterCommentSvc := services.NewChapterCommentService(db)
		chapterCommentHandler := httpapi.NewChapterCommentHandler(chapterCommentSvc, authSvc)
		chapterCommentHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de comentarios de capitulo registradas")

		uploadSvc := services.NewUploadService(db, storage)
		if cfg.EnableWorker && cfg.UploadPipelineEnabled {
			redisAddr := getRedisAddr(cfg)
			asynqEnqueuer := queue.NewClient(redisAddr)
			uploadSvc.SetEnqueuer(asynqEnqueuer)
			webhookSvc.SetEnqueuer(asynqEnqueuer)
			slog.Info("Asynq enqueuer configurado", "redis", redisAddr)
		} else if !cfg.UploadPipelineEnabled {
			slog.Warn("UPLOAD_PIPELINE_ENABLED=false: novo fluxo de upload desligado; enqueuer mantido em noop (nenhum job novo sera enfileirado)")
		}
		uploadHandler := httpapi.NewUploadHandler(uploadSvc, authSvc, storage, db, nil)
		uploadHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de upload registradas")

		// OIDC / OAuth2
		oidcSvc := oidc.NewAuthService(db, authSvc)
		oidcHandler := httpapi.NewOIDCHandler(oidcSvc, authSvc)
		oidcHandler.RegisterRoutes(authzRouter)

		if cfg.OIDCGoogleClientID != "" && cfg.OIDCGoogleClientSecret != "" {
			googleProvider := oidc.GoogleConfig(cfg.OIDCGoogleClientID, cfg.OIDCGoogleClientSecret)
			oidc.RegisterProvider("google", googleProvider)
			slog.Info("provedor OIDC Google registrado")
		}
		if cfg.OIDCGitHubClientID != "" && cfg.OIDCGitHubClientSecret != "" {
			githubProvider := oidc.GitHubConfig(cfg.OIDCGitHubClientID, cfg.OIDCGitHubClientSecret)
			oidc.RegisterProvider("github", githubProvider)
			slog.Info("provedor OIDC GitHub registrado")
		}
		slog.Info("rotas de OIDC registradas")

		settingsHandler.SetAuditService(auditSvc)

		auditHandler := httpapi.NewAuditHandler(auditSvc)
		auditHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de auditoria registradas")

		rolesHandler := httpapi.NewRolesHandler(db)
		rolesHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de roles registradas")

		// Passkeys (WebAuthn) — servico compartilha o gerente de sessoes com o restante da API.
		passkeySvc, err := auth.NewService(authCfg, pool, auth.NewMemoryLimiter(), auditSvc, sm)
		if err != nil {
			slog.Error("falha ao inicializar servico de passkeys", "err", err)
			os.Exit(1)
		}
		passkeyHandler := httpapi.NewPasskeyHandler(passkeySvc, sm)
		passkeyHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de passkey registradas")

		// Busca: escolher engine baseado na config
		var searchEngine ports.SearchEngine = postgres.New(db)
		if searchEngineSetting, _, err := settingsSvc.Get(context.Background(), "search_engine"); err == nil {
			var engine string
			if err := json.Unmarshal(searchEngineSetting.Value, &engine); err == nil && engine == "meilisearch" {
				meiliCfg := meilisearch.Config{
					Host:   cfg.MeilisearchURL,
					APIKey: cfg.MeilisearchAPIKey,
					Index:  "mangashelf",
				}
				meili, err := meilisearch.New(meiliCfg)
				if err != nil {
					slog.Warn("falha ao inicializar meilisearch, caindo para postgres", "err", err)
				} else {
					searchEngine = meili
					slog.Info("busca meilisearch inicializada", "host", cfg.MeilisearchURL)
				}
			}
		}

		searchSvc := services.NewSearchService(db, searchEngine)
		searchHandler := httpapi.NewSearchHandler(searchSvc, seriesSvc, imageSvc)
		// Rate limiting para busca pública (ex: 30 req/min por IP)
		searchLimiter := newSearchRateLimiter()
		authzRouter.HandlePolicy(http.MethodGet, "/search", authz.Public(), searchLimiter(searchHandler.Search))
		slog.Info("rotas de busca registradas")

		recSvc := services.NewRecommendationService(db)
		recHandler := httpapi.NewRecommendationsHandler(recSvc, authSvc, mediaSvc)
		recHandler.RegisterRoutes(authzRouter)
		slog.Info("rotas de recomendacoes registradas")
	} else {
		slog.Warn("DATABASE_URL nao definida; rotas de auth e catalogo indisponiveis")
	}

	r.Mount("/", authzRouter)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
		IdleTimeout:       cfg.IdleTimeout,
	}

	go func() {
		slog.Info("api ouvindo", "addr", srv.Addr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("api falhou", "err", err)
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		slog.Error("desligamento falhou", "err", err)
	}
	slog.Info("api desligado")
}

func buildAllowedOrigins(cfg *config.Config) map[string]struct{} {
	origins := map[string]struct{}{}
	u, err := url.Parse(cfg.PUBLICURL)
	if err == nil {
		origins[u.Scheme+"://"+u.Host] = struct{}{}
	}
	origins["http://localhost:3000"] = struct{}{}
	for _, o := range splitEnv(os.Getenv("EXTRA_ORIGINS"), "") {
		origins[o] = struct{}{}
	}
	return origins
}

func splitEnv(v, def string) []string {
	if v == "" {
		v = def
	}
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

func parsePrefixes(cidrs []string) []netip.Prefix {
	var prefixes []netip.Prefix
	for _, c := range cidrs {
		if p, err := netip.ParsePrefix(c); err == nil {
			prefixes = append(prefixes, p)
		}
	}
	return prefixes
}

func loadEncryptionKeys() []auth.EncryptionKey {
	raw := os.Getenv("AUTH_ENCRYPTION_KEYS")
	if raw == "" {
		if secrets := loadSecretsFromFile(cfgDataDir()); secrets["AUTH_ENCRYPTION_KEYS"] != "" {
			raw = secrets["AUTH_ENCRYPTION_KEYS"]
		}
	}
	if raw == "" {
		key := make([]byte, 32)
		if _, err := rand.Read(key); err == nil {
			writeSecret(cfgDataDir(), "AUTH_ENCRYPTION_KEYS", base64.StdEncoding.EncodeToString(key))
			return []auth.EncryptionKey{{ID: 1, Key: key}}
		}
		return nil
	}
	parts := strings.Split(raw, ",")
	keys := make([]auth.EncryptionKey, 0, len(parts))
	for i, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		key, err := base64.StdEncoding.DecodeString(p)
		if err != nil || len(key) != 32 {
			continue
		}
		keys = append(keys, auth.EncryptionKey{ID: int16(i + 1), Key: key})
	}
	return keys
}

func loadHMACKey() []byte {
	raw := os.Getenv("AUTH_HMAC_KEY")
	if raw == "" {
		if secrets := loadSecretsFromFile(cfgDataDir()); secrets["AUTH_HMAC_KEY"] != "" {
			raw = secrets["AUTH_HMAC_KEY"]
		}
	}
	if raw == "" {
		key := make([]byte, 32)
		rand.Read(key)
		writeSecret(cfgDataDir(), "AUTH_HMAC_KEY", hex.EncodeToString(key))
		return key
	}
	key, err := hex.DecodeString(raw)
	if err != nil || len(key) != 32 {
		key = make([]byte, 32)
		rand.Read(key)
		writeSecret(cfgDataDir(), "AUTH_HMAC_KEY", hex.EncodeToString(key))
	}
	return key
}

func loadSecretsFromFile(dataDir string) map[string]string {
	if dataDir == "" {
		dataDir = "./data"
	}
	path := dataDir + "/secrets.json"
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var secrets map[string]string
	if err := json.Unmarshal(data, &secrets); err != nil {
		return nil
	}
	return secrets
}

func writeSecret(dataDir, key, value string) {
	if dataDir == "" {
		dataDir = "./data"
	}
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		slog.Warn("falha ao criar diretorio de segredos", "dir", dataDir, "err", err)
		return
	}
	path := dataDir + "/secrets.json"
	var secrets map[string]string
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &secrets)
	}
	if secrets == nil {
		secrets = make(map[string]string)
	}
	secrets[key] = value
	data, _ := json.MarshalIndent(secrets, "", "  ")
	if err := os.WriteFile(path, data, 0600); err != nil {
		slog.Warn("falha ao gravar segredo", "key", key, "err", err)
	} else {
		slog.Info("segredo gravado", "key", key, "path", path)
	}
}

func cfgDataDir() string {
	return os.Getenv("DATA_DIR")
}

func corsMiddleware(cfg *config.Config) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CSRF-Token, X-MS-Admin")
			w.Header().Set("Access-Control-Expose-Headers", "X-CSRF-Token")

			origin := r.Header.Get("Origin")
			if origin != "" {
				if _, ok := buildAllowedOrigins(cfg)[origin]; ok {
					w.Header().Set("Access-Control-Allow-Origin", origin)
				}
			}

			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusOK)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func setupRequiredMiddleware(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			path := r.URL.Path

			if path == "/healthz" || path == "/readyz" {
				next.ServeHTTP(w, r)
				return
			}

			var count int
			err := pool.QueryRow(r.Context(), `SELECT count(*) FROM users`).Scan(&count)
			if err != nil {
				http.Error(w, "erro interno", http.StatusInternalServerError)
				return
			}

			if path == "/setup" || path == "/setup/status" {
				if count > 0 {
					http.Error(w, "setup nao disponivel", http.StatusNotFound)
					return
				}
				next.ServeHTTP(w, r)
				return
			}

			if count == 0 {
				if strings.HasPrefix(path, "/api/") {
					http.Error(w, "setup necessario", http.StatusForbidden)
				} else {
					http.Redirect(w, r, "/setup", http.StatusFound)
				}
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func securityHeadersMiddleware(cfg *config.Config) func(http.Handler) http.Handler {
	secure := cfg.CookieSecureBool()
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Referrer-Policy", "no-referrer")
			w.Header().Set("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
			w.Header().Set("Cross-Origin-Opener-Policy", "same-origin")
			w.Header().Set("X-Frame-Options", "DENY")
			if secure {
				w.Header().Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
			}
			next.ServeHTTP(w, r)
		})
	}
}

// uploadPipelineMiddleware e a trava de reversao da Etapa 10.
// Quando o novo fluxo esta desligado (UPLOAD_PIPELINE_ENABLED=false), bloqueia
// as rotas de escrita de /admin/batches com 503 claro, sem tocar em dados ja
// persistidos. Leituras (GET/HEAD/OPTIONS) continuam disponiveis.
func uploadPipelineMiddleware(enabled bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !enabled && strings.HasPrefix(r.URL.Path, "/admin/batches") {
				switch r.Method {
				case http.MethodGet, http.MethodHead, http.MethodOptions:
					next.ServeHTTP(w, r)
					return
				}
				w.Header().Set("Retry-After", "300")
				http.Error(w, "pipeline de upload desativado (UPLOAD_PIPELINE_ENABLED=false); nenhum job novo e aceito", http.StatusServiceUnavailable)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func rateLimitMiddleware(authCfg auth.Config, sm *scs.SessionManager) func(http.Handler) http.Handler {
	limiter := auth.NewMemoryLimiter()
	hmacKey := authCfg.HMACKey
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			path := r.URL.Path
			if !strings.HasPrefix(path, "/auth/") && !strings.HasPrefix(path, "/me/follows") && path != "/me/notifications" {
				next.ServeHTTP(w, r)
				return
			}
			ip := auth.ClientIP(r, authCfg.TrustedProxies, authCfg.ClientIPHeader)

			switch {
			case (path == "/auth/login" || path == "/auth/mobile/login") && r.Method == http.MethodPost:
				email := extractEmailFromBody(r)
				emailHash := ""
				if email != "" && len(hmacKey) > 0 {
					h := sha256.New()
					h.Write(hmacKey)
					h.Write([]byte(email))
					emailHash = hex.EncodeToString(h.Sum(nil))
				}
				keys := auth.LoginKeys(ip, emailHash)
				if d, _ := limiter.AllowAll(r.Context(), keys); !d.Allowed {
					w.Header().Set("Retry-After", d.RetryAfter.String())
					http.Error(w, "rate limited", http.StatusTooManyRequests)
					return
				}
			case (path == "/auth/register" || path == "/auth/mobile/register") && r.Method == http.MethodPost:
				keys := auth.RegisterKeys(ip)
				if d, _ := limiter.AllowAll(r.Context(), keys); !d.Allowed {
					w.Header().Set("Retry-After", d.RetryAfter.String())
					http.Error(w, "rate limited", http.StatusTooManyRequests)
					return
				}
			case path == "/auth/password/forgot" && r.Method == http.MethodPost:
				email := extractEmailFromBody(r)
				emailHash := ""
				if email != "" && len(hmacKey) > 0 {
					h := sha256.New()
					h.Write(hmacKey)
					h.Write([]byte(email))
					emailHash = hex.EncodeToString(h.Sum(nil))
				}
				keys := auth.ForgotKeys(ip, emailHash)
				if d, _ := limiter.AllowAll(r.Context(), keys); !d.Allowed {
					w.Header().Set("Retry-After", d.RetryAfter.String())
					http.Error(w, "rate limited", http.StatusTooManyRequests)
					return
				}
			case path == "/auth/mfa/verify" && r.Method == http.MethodPost:
				sid := sm.GetString(r.Context(), "sid")
				uid := sm.GetString(r.Context(), "uid")
				keys := auth.MFAKeys(sid, uid)
				if d, _ := limiter.AllowAll(r.Context(), keys); !d.Allowed {
					w.Header().Set("Retry-After", d.RetryAfter.String())
					http.Error(w, "rate limited", http.StatusTooManyRequests)
					return
				}
			case (strings.HasPrefix(path, "/me/follows") || path == "/me/notifications") && (r.Method == http.MethodPost || r.Method == http.MethodDelete || r.Method == http.MethodGet):
				keys := []auth.KeyRule{
					{Key: "ip:" + ip.String(), Rule: auth.Rule{Limit: 60, Window: time.Minute}},
				}
				if d, _ := limiter.AllowAll(r.Context(), keys); !d.Allowed {
					w.Header().Set("Retry-After", d.RetryAfter.String())
					http.Error(w, "rate limited", http.StatusTooManyRequests)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func extractEmailFromBody(r *http.Request) string {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return ""
	}
	r.Body = io.NopCloser(bytes.NewReader(body))
	var m map[string]string
	if err := json.Unmarshal(body, &m); err != nil {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(m["email"]))
}

// newSearchRateLimiter cria um rate limiter simples para busca pública
// Usa memória in-process; para produção multi-instance usar Redis
func newSearchRateLimiter() func(http.HandlerFunc) http.HandlerFunc {
	type clientState struct {
		count       int
		windowStart time.Time
	}
	var mu sync.Mutex
	clients := make(map[string]*clientState)
	const maxRequests = 30 // por janela
	const window = time.Minute

	return func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			ip := r.RemoteAddr
			if forwarded := r.Header.Get("X-Forwarded-For"); forwarded != "" {
				ip = strings.Split(forwarded, ",")[0]
			}

			mu.Lock()
			state, ok := clients[ip]
			now := time.Now()
			if !ok || now.Sub(state.windowStart) > window {
				clients[ip] = &clientState{count: 1, windowStart: now}
				mu.Unlock()
				next.ServeHTTP(w, r)
				return
			}
			if state.count >= maxRequests {
				mu.Unlock()
				w.Header().Set("Retry-After", "60")
				http.Error(w, "rate limited", http.StatusTooManyRequests)
				return
			}
			state.count++
			mu.Unlock()
			next.ServeHTTP(w, r)
		}
	}
}

func runMigrations(ctx context.Context, pool *pgxpool.Pool) error {
	const migrationLockID = 0x4D414E4741534845 // "MANGASHE" as uint64
	locked := false
	err := pool.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1)`, migrationLockID).Scan(&locked)
	if err != nil {
		return err
	}
	if !locked {
		slog.Info("outro processo esta executando migrations, aguardando...")
		locked = false
		err := pool.QueryRow(ctx, `SELECT pg_advisory_xact_lock($1)`, migrationLockID).Scan(&locked)
		if err != nil {
			return err
		}
	}

	_, err = pool.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
	if err != nil {
		return err
	}

	var count int
	err = pool.QueryRow(ctx, `SELECT count(*) FROM schema_migrations`).Scan(&count)
	if err != nil {
		return err
	}
	var seriesExists bool
	err = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='series')`).Scan(&seriesExists)
	if err != nil {
		return err
	}
	if count == 0 {
		if !seriesExists {
			// Banco novo: não pre-popular, deixar o loop abaixo executar todas as migrations
			slog.Info("banco novo detectado, executando todas as migrations")
		} else {
			// Banco existente sem schema_migrations: marcar todas as migrations conhecidas como aplicadas
			migrationsDir := "migrations"
			entries, _ := os.ReadDir(migrationsDir)
			for _, entry := range entries {
				if !entry.IsDir() {
					continue
				}
				name := entry.Name()
				upFile := filepath.Join(migrationsDir, name, "up.sql")
				if _, err := os.Stat(upFile); os.IsNotExist(err) {
					continue
				}
				_, _ = pool.Exec(ctx, `INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING`, name)
			}
			slog.Info("schema_migrations inicializado com migrations existentes")
			return nil
		}
	} else if !seriesExists {
		// schema_migrations tem entradas mas tabelas não existem: limpar e executar tudo
		slog.Info("schema_migrations inconsistente (tabelas ausentes), resetando e executando todas as migrations")
		_, _ = pool.Exec(ctx, `DELETE FROM schema_migrations`)
	}

	migrationsDir := "migrations"
	entries, err := os.ReadDir(migrationsDir)
	if err != nil {
		return err
	}

	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		upFile := filepath.Join(migrationsDir, name, "up.sql")
		if _, err := os.Stat(upFile); os.IsNotExist(err) {
			continue
		}
		var applied bool
		err := pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE name = $1)`, name).Scan(&applied)
		if err != nil {
			return err
		}
		if applied {
			continue
		}
		sqlBytes, err := os.ReadFile(upFile)
		if err != nil {
			return err
		}
		_, err = pool.Exec(ctx, string(sqlBytes))
		if err != nil {
			// Se o erro for "already exists", pular (migration parcialmente aplicada)
			if strings.Contains(err.Error(), "already exists") {
				slog.Warn("migration parcialmente aplicada, pulando", "name", name, "err", err)
			} else {
				return err
			}
		}
		_, err = pool.Exec(ctx, `INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING`, name)
		if err != nil {
			return err
		}
		slog.Info("migration aplicada", "name", name)
	}

	return nil
}

func getRedisAddr(cfg *config.Config) string {
	if addr := os.Getenv("REDIS_ADDR"); addr != "" {
		return addr
	}
	return "localhost:6379"
}
