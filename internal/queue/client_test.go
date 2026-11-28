package queue

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/hibiken/asynq"
	"github.com/mangashelf/mangashelf/internal/jobs"
)

func TestClientEnqueue(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping integration test in short mode")
	}

	redisAddr := os.Getenv("MANGASHELF_REDIS_TEST")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}

	client := NewClient(redisAddr)
	defer client.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	args := jobs.IngestItemArgs{ItemID: "test-item-123"}
	err := client.Enqueue(ctx, "ingest", args)
	if err != nil {
		if strings.Contains(err.Error(), "connect") || strings.Contains(err.Error(), "dial") {
			t.Skip("Redis not available, skipping integration test: " + err.Error())
		}
		t.Errorf("Enqueue failed: %v", err)
	}
}

func TestClientEnqueueIngestItem(t *testing.T) {
	if testing.Short() {
		t.Skip("skipping integration test in short mode")
	}

	redisAddr := os.Getenv("MANGASHELF_REDIS_TEST")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}

	client := NewClient(redisAddr)
	defer client.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	err := client.EnqueueIngestItem(ctx, "test-item-456")
	if err != nil {
		if strings.Contains(err.Error(), "connect") || strings.Contains(err.Error(), "dial") {
			t.Skip("Redis not available, skipping integration test: " + err.Error())
		}
		t.Errorf("EnqueueIngestItem failed: %v", err)
	}
}

func TestJobPayloadMarshaling(t *testing.T) {
	args := jobs.IngestItemArgs{ItemID: "test-item-789"}

	payload, err := json.Marshal(args)
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}

	var decoded jobs.IngestItemArgs
	if err := json.Unmarshal(payload, &decoded); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}

	if decoded.ItemID != args.ItemID {
		t.Errorf("ItemID mismatch: got %q, want %q", decoded.ItemID, args.ItemID)
	}

	kind := args.Kind()
	if kind != "ingest_item" {
		t.Errorf("Kind() = %q, want %q", kind, "ingest_item")
	}
}

func TestAsynqTaskCreation(t *testing.T) {
	args := jobs.IngestItemArgs{ItemID: "test-item-asynq"}

	payload, _ := json.Marshal(args)
	task := asynq.NewTask(args.Kind(), payload, asynq.MaxRetry(5), asynq.Timeout(10*time.Minute))

	if task.Type() != "ingest_item" {
		t.Errorf("task type = %q, want %q", task.Type(), "ingest_item")
	}

	var decoded jobs.IngestItemArgs
	if err := json.Unmarshal(task.Payload(), &decoded); err != nil {
		t.Fatalf("unmarshal task payload: %v", err)
	}

	if decoded.ItemID != args.ItemID {
		t.Errorf("decoded ItemID = %q, want %q", decoded.ItemID, args.ItemID)
	}

	if task.ResultWriter() != nil {
		t.Error("task should not have result writer by default")
	}

	_ = task // MaxRetry is set at enqueue time, not accessible directly on task
}

func TestServerHandleIngestItemUnmarshal(t *testing.T) {
	args := jobs.IngestItemArgs{ItemID: "test-unmarshal"}

	payload, _ := json.Marshal(args)
	task := asynq.NewTask(args.Kind(), payload)

	var decoded jobs.IngestItemArgs
	if err := json.Unmarshal(task.Payload(), &decoded); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}

	if decoded.ItemID != args.ItemID {
		t.Errorf("ItemID mismatch: got %q, want %q", decoded.ItemID, args.ItemID)
	}
}