package queue

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"time"

	"github.com/hibiken/asynq"
	"github.com/mangashelf/mangashelf/internal/jobs"
	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/services"
)

type Client struct {
	redisAddr string
	client    *asynq.Client
}

func NewClient(redisAddr string) *Client {
	return &Client{
		redisAddr: redisAddr,
		client:    asynq.NewClient(asynq.RedisClientOpt{Addr: redisAddr}),
	}
}

func (c *Client) Close() error {
	return c.client.Close()
}

func (c *Client) Enqueue(ctx context.Context, queue string, args any) error {
	payload, err := json.Marshal(args)
	if err != nil {
		return fmt.Errorf("marshal job args: %w", err)
	}

	kind := queue
	if k, ok := args.(interface{ Kind() string }); ok {
		kind = k.Kind()
	}
	if queue == "" {
		queue = "default"
	}

	task := asynq.NewTask(kind, payload, asynq.MaxRetry(5), asynq.Timeout(10*time.Minute), asynq.Queue(queue))

	info, err := c.client.EnqueueContext(ctx, task)
	if err != nil {
		return fmt.Errorf("enqueue job: %w", err)
	}

	slog.Info("job enqueued", "id", info.ID, "queue", info.Queue, "type", info.Type)
	return nil
}

func (c *Client) EnqueueIngestItem(ctx context.Context, itemID string) error {
	return c.Enqueue(ctx, "ingest", jobs.IngestItemArgs{ItemID: itemID})
}

func (c *Client) EnqueueWebhookDispatch(ctx context.Context, webhookID, event string, data any) error {
	return c.Enqueue(ctx, "webhooks", jobs.WebhookDispatchArgs{
		WebhookID: webhookID,
		Event:     event,
		Data:      data,
	})
}

type Server struct {
	redisAddr   string
	concurrency int
	srv         *asynq.Server
	mux         *asynq.ServeMux
	db          *sql.DB
	storage     ports.MultipartStorage
	webhookSvc  *services.WebhookService
}

func NewServer(redisAddr string, concurrency int, db *sql.DB, storage ports.MultipartStorage, webhookSvc *services.WebhookService) *Server {
	srv := asynq.NewServer(
		asynq.RedisClientOpt{Addr: redisAddr},
		asynq.Config{
			Concurrency: concurrency,
			Queues: map[string]int{
				"ingest":   10,
				"webhooks": 5,
			},
		},
	)
	return &Server{
		redisAddr:   redisAddr,
		concurrency: concurrency,
		srv:         srv,
		mux:         asynq.NewServeMux(),
		db:          db,
		storage:     storage,
		webhookSvc:  webhookSvc,
	}
}

func (s *Server) Start() error {
	s.mux.HandleFunc(jobs.IngestItemArgs{}.Kind(), s.handleIngestItem)
	s.mux.HandleFunc(jobs.WebhookDispatchArgs{}.Kind(), s.handleWebhookDispatch)
	slog.Info("worker server starting", "concurrency", s.concurrency)
	return s.srv.Run(s.mux)
}

func (s *Server) Shutdown() {
	s.srv.Shutdown()
}

func (s *Server) handleIngestItem(ctx context.Context, t *asynq.Task) error {
	var args jobs.IngestItemArgs
	if err := json.Unmarshal(t.Payload(), &args); err != nil {
		return fmt.Errorf("unmarshal ingest item args: %w", err)
	}

	slog.Info("processing ingest job", "item_id", args.ItemID)
	
	if err := services.ProcessItem(s.db, s.storage, args.ItemID); err != nil {
		slog.Error("ingest job failed", "item_id", args.ItemID, "err", err)
		return err
	}

	slog.Info("ingest job completed", "item_id", args.ItemID)
	return nil
}

func (s *Server) handleWebhookDispatch(ctx context.Context, t *asynq.Task) error {
	var args jobs.WebhookDispatchArgs
	if err := json.Unmarshal(t.Payload(), &args); err != nil {
		return fmt.Errorf("unmarshal webhook dispatch args: %w", err)
	}

	slog.Info("processing webhook dispatch", "webhook_id", args.WebhookID, "event", args.Event)

	if s.webhookSvc == nil {
		return fmt.Errorf("webhook service not configured")
	}

	wh, err := s.webhookSvc.Get(ctx, args.WebhookID)
	if err != nil {
		slog.Error("webhook not found", "webhook_id", args.WebhookID, "err", err)
		return err
	}

	if err := s.webhookSvc.DispatchWebhook(ctx, wh, args.Event, args.Data); err != nil {
		slog.Error("webhook dispatch failed", "webhook_id", args.WebhookID, "event", args.Event, "err", err)
		_ = s.webhookSvc.RecordFailure(ctx, args.WebhookID)
		return err
	}

	_ = s.webhookSvc.RecordSuccess(ctx, args.WebhookID)
	slog.Info("webhook dispatch completed", "webhook_id", args.WebhookID, "event", args.Event)
	return nil
}