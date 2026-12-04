package main

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	_ "github.com/lib/pq"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/local"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/s3"
	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/observability"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/reaper"
	"github.com/mangashelf/mangashelf/internal/services"
)

func main() {
	cfg, err := config.LoadWorker()
	if err != nil {
		slog.Error("config invalido", "err", err)
		os.Exit(1)
	}

	observability.Init()

	ctx := context.Background()

	var db *sql.DB
	if cfg.DatabaseURL != "" {
		db, err = sql.Open("postgres", cfg.DatabaseURL)
		if err != nil {
			slog.Error("falha ao abrir banco", "err", err)
			os.Exit(1)
		}
		defer db.Close()
		if err := db.PingContext(ctx); err != nil {
			slog.Error("falha ao pingar banco", "err", err)
			os.Exit(1)
		}
		slog.Info("banco conectado")
	} else {
		slog.Error("DATABASE_URL nao definida")
		os.Exit(1)
	}

	var st ports.MultipartStorage
	switch cfg.StorageDriver {
	case "s3":
		s, err := s3.New(s3.S3Config{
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
		st = s
		slog.Info("storage s3 inicializado", "bucket", cfg.S3Bucket, "endpoint", cfg.S3Endpoint)
	case "local":
		st = local.New(cfg.DataDir)
		slog.Info("storage local inicializado", "dir", cfg.DataDir)
	default:
		slog.Error("storage driver invalido", "driver", cfg.StorageDriver)
		os.Exit(1)
	}

	interval := mustDuration(os.Getenv("REAPER_INTERVAL"), 15*time.Minute)
	staleHours := mustDuration(os.Getenv("REAPER_STALE_BATCH_HOURS"), 24*time.Hour)
	abandonedHours := mustDuration(os.Getenv("REAPER_ABANDONED_MULTIPART_HOURS"), 1*time.Hour)
	orphanPrefix := getenv("REAPER_ORPHAN_PREFIX", "staging/")

	r := reaper.New(reaper.NewSQLQueryer(db), st, slog.Default(), reaper.Options{
		StaleBatchHours: staleHours,
		AbandonedHours:  abandonedHours,
		OrphanPrefix:    orphanPrefix,
	})

	// Servidor de métricas Prometheus (reaper é processo separado).
	metricsPort := getenv("REAPER_METRICS_PORT", "8082")
	go func() {
		mux := http.NewServeMux()
		mux.Handle("/metrics", observability.Handler())
		mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("ok"))
		})
		addr := ":" + metricsPort
		slog.Info("reaper: servidor de métricas ouvindo", "addr", addr)
		if err := http.ListenAndServe(addr, mux); err != nil {
			slog.Error("reaper: servidor de métricas falhou", "err", err)
		}
	}()

	// Scheduler de capítulos agendados: publica automaticamente os que chegaram ao horário.
	chapterSvc := services.NewChapterService(db, nil, st, "public", 0)
	followSvc := services.NewFollowService(db)
	schedInterval := mustDuration(os.Getenv("SCHEDULER_INTERVAL"), 1*time.Minute)
	go func() {
		slog.Info("scheduler de capítulos agendados iniciado", "interval", schedInterval)
		t := time.NewTicker(schedInterval)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				published, err := chapterSvc.PublishScheduled(ctx)
				if err != nil {
					slog.Warn("scheduler: falha ao publicar agendados", "err", err)
					continue
				}
				if len(published) > 0 {
					slog.Info("scheduler: capítulos publicados", "count", len(published))
					// Notify followers for each series that had chapters published
					seriesNotified := make(map[string]bool)
					now := time.Now()
					for _, ch := range published {
						if ch.SeriesID != "" && !seriesNotified[ch.SeriesID] {
							if err := followSvc.NotifyFollowersOfSeries(ctx, ch.SeriesID, now); err != nil {
								slog.Warn("scheduler: failed to notify followers", "series_id", ch.SeriesID, "err", err)
							}
							seriesNotified[ch.SeriesID] = true
						}
					}
				}
			}
		}
	}()

	slog.Info("reaper iniciado",
		"interval", interval, "stale_batch_hours", staleHours.Hours(),
		"abandoned_hours", abandonedHours.Hours(), "orphan_prefix", orphanPrefix,
	)

	// Execução imediata na inicialização, depois por intervalo.
	if err := r.RunOnce(ctx); err != nil {
		slog.Warn("reaper: primeira varredura concluída com erros", "err", err)
	}

	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)

	for {
		select {
		case <-quit:
			slog.Info("reaper desligando")
			return
		case <-ticker.C:
			if err := r.RunOnce(ctx); err != nil {
				slog.Warn("reaper: varredura concluída com erros", "err", err)
			}
		}
	}
}

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func mustDuration(s string, def time.Duration) time.Duration {
	s = strings.TrimSpace(s)
	if s == "" {
		return def
	}
	d, err := time.ParseDuration(s)
	if err != nil {
		return def
	}
	return d
}
