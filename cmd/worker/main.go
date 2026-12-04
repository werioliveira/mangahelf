package main

import (
	"context"
	"database/sql"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/lib/pq"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/local"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/s3"
	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/queue"
	"github.com/mangashelf/mangashelf/internal/services"
)

func main() {
	cfg, err := config.LoadWorker()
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
	} else {
		slog.Error("DATABASE_URL nao definida")
		os.Exit(1)
	}

	var storage ports.MultipartStorage
	switch cfg.StorageDriver {
	case "s3":
		st, err := s3.New(s3.S3Config{
			Endpoint:        cfg.S3Endpoint,
			Region:          cfg.S3Region,
			Bucket:          cfg.S3Bucket,
			AccessKey:       cfg.S3AccessKey,
			SecretKey:       cfg.S3SecretKey,
			ForcePathStyle:  cfg.S3ForcePathStyle,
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
	default:
		slog.Error("storage driver invalido", "driver", cfg.StorageDriver)
		os.Exit(1)
	}

	redisAddr := getRedisAddr(cfg)
	slog.Info("conectando ao Redis", "addr", redisAddr)

	concurrency := 3
	if cfg.Env == "development" {
		concurrency = 2
	}

	webhookSvc := services.NewWebhookService(db)

	server := queue.NewServer(redisAddr, concurrency, db, storage, webhookSvc)

	// Trava de reversao da Etapa 10: com UPLOAD_PIPELINE_ENABLED=false o worker
	// pausa o consumo (nao inicia o servidor Asynq) sem descartar jobs ja
	// persistidos no Redis. Ao reativar a flag, o worker volta a consumir.
	if !cfg.UploadPipelineEnabled {
		slog.Warn("UPLOAD_PIPELINE_ENABLED=false: worker em pausa, nao consumira jobs ate a flag ser reativada")
		quit := make(chan os.Signal, 1)
		signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
		<-quit
		slog.Info("worker (pausado) desligado")
		return
	}

	go func() {
		slog.Info("worker iniciado", "concurrency", concurrency)
		if err := server.Start(); err != nil {
			slog.Error("worker falhou", "err", err)
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	slog.Info("desligando worker...")
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	server.Shutdown()
	slog.Info("worker desligado")
}

func getRedisAddr(cfg *config.Config) string {
	if addr := os.Getenv("REDIS_ADDR"); addr != "" {
		return addr
	}
	return "localhost:6379"
}