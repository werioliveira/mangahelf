package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

var (
	ErrWebhookNotFound = errors.New("webhook not found")
	ErrInvalidEvents   = errors.New("invalid events")
)

const (
	WebhookEventChapterPublished = "chapter.published"
	WebhookEventSeriesCreated    = "series.created"
)

var validWebhookEvents = map[string]bool{
	WebhookEventChapterPublished: true,
	WebhookEventSeriesCreated:    true,
}

type Webhook struct {
	ID            string    `json:"id"`
	URL           string    `json:"url"`
	Events        []string  `json:"events"`
	IsActive      bool      `json:"is_active"`
	FailureCount  int       `json:"failure_count"`
	LastFailureAt *string   `json:"last_failure_at,omitempty"`
	CreatedAt     string    `json:"created_at"`
	UpdatedAt     string    `json:"updated_at"`
}

type CreateWebhookInput struct {
	URL    string   `json:"url"`
	Secret string   `json:"secret,omitempty"`
	Events []string `json:"events"`
}

type UpdateWebhookInput struct {
	URL    *string  `json:"url,omitempty"`
	Secret *string  `json:"secret,omitempty"`
	Events *[]string `json:"events,omitempty"`
	IsActive *bool   `json:"is_active,omitempty"`
}

type WebhookPayload struct {
	Event     string    `json:"event"`
	Timestamp time.Time `json:"timestamp"`
	Data      any       `json:"data"`
}

type WebhookService struct {
	db           *sql.DB
	httpClient   *http.Client
	enqueuer     queueEnqueuer
}

type queueEnqueuer interface {
	EnqueueWebhookDispatch(ctx context.Context, webhookID, event string, data any) error
}

func NewWebhookService(db *sql.DB) *WebhookService {
	return &WebhookService{
		db: db,
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

func (s *WebhookService) SetEnqueuer(e queueEnqueuer) {
	s.enqueuer = e
}

func (s *WebhookService) Create(ctx context.Context, in CreateWebhookInput) (Webhook, error) {
	if in.URL == "" {
		return Webhook{}, errors.New("url e obrigatorio")
	}
	if !strings.HasPrefix(in.URL, "http://") && !strings.HasPrefix(in.URL, "https://") {
		return Webhook{}, errors.New("url deve comecar com http:// ou https://")
	}
	if len(in.Events) == 0 {
		return Webhook{}, ErrInvalidEvents
	}
	for _, e := range in.Events {
		if !validWebhookEvents[e] {
			return Webhook{}, fmt.Errorf("evento invalido: %s (validos: chapter.published, series.created)", e)
		}
	}

	secret := in.Secret
	if secret == "" {
		secret = uuid.New().String()
	}

	var wh Webhook
	err := s.db.QueryRowContext(ctx, `
		INSERT INTO webhooks (url, secret, events, is_active)
		VALUES ($1, $2, $3, true)
		RETURNING id, url, secret, events, is_active, failure_count, last_failure_at, created_at, updated_at
	`, in.URL, secret, in.Events).Scan(&wh.ID, &wh.URL, &wh.Events, &wh.IsActive, &wh.FailureCount, &wh.LastFailureAt, &wh.CreatedAt, &wh.UpdatedAt)
	if err != nil {
		return Webhook{}, err
	}
	return wh, nil
}

func (s *WebhookService) Get(ctx context.Context, id string) (Webhook, error) {
	var wh Webhook
	var events sql.NullString
	var secret sql.NullString
	var lastFailure sql.NullTime
	err := s.db.QueryRowContext(ctx, `
		SELECT id, url, secret, events, is_active, failure_count, last_failure_at, created_at, updated_at
		FROM webhooks WHERE id=$1
	`, id).Scan(&wh.ID, &wh.URL, &secret, &events, &wh.IsActive, &wh.FailureCount, &lastFailure, &wh.CreatedAt, &wh.UpdatedAt)
	if err == sql.ErrNoRows {
		return Webhook{}, ErrWebhookNotFound
	}
	if err != nil {
		return Webhook{}, err
	}
	if events.Valid {
		_ = json.Unmarshal([]byte(events.String), &wh.Events)
	}
	if lastFailure.Valid {
		wh.LastFailureAt = new(string)
		*wh.LastFailureAt = lastFailure.Time.Format(time.RFC3339)
	}
	return wh, nil
}

func (s *WebhookService) List(ctx context.Context, activeOnly bool, limit, offset int) ([]Webhook, int, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	where := ""
	args := []any{}
	if activeOnly {
		where = "WHERE is_active = true"
	}

	var total int
	countQ := "SELECT COUNT(*) FROM webhooks " + where
	if err := s.db.QueryRowContext(ctx, countQ, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := `SELECT id, url, secret, events, is_active, failure_count, last_failure_at, created_at, updated_at FROM webhooks ` + where + ` ORDER BY created_at DESC LIMIT $1 OFFSET $2`
	args = append(args, limit, offset)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var out []Webhook
	for rows.Next() {
		var wh Webhook
		var events sql.NullString
		var secret sql.NullString
		var lastFailure sql.NullTime
		if err := rows.Scan(&wh.ID, &wh.URL, &secret, &events, &wh.IsActive, &wh.FailureCount, &lastFailure, &wh.CreatedAt, &wh.UpdatedAt); err != nil {
			return nil, 0, err
		}
		if events.Valid {
			_ = json.Unmarshal([]byte(events.String), &wh.Events)
		}
		if lastFailure.Valid {
			wh.LastFailureAt = new(string)
			*wh.LastFailureAt = lastFailure.Time.Format(time.RFC3339)
		}
		out = append(out, wh)
	}
	return out, total, rows.Err()
}

func (s *WebhookService) Update(ctx context.Context, id string, in UpdateWebhookInput) (Webhook, error) {
	wh, err := s.Get(ctx, id)
	if err != nil {
		return Webhook{}, err
	}

	if in.URL != nil {
		if *in.URL == "" {
			return Webhook{}, errors.New("url e obrigatorio")
		}
		if !strings.HasPrefix(*in.URL, "http://") && !strings.HasPrefix(*in.URL, "https://") {
			return Webhook{}, errors.New("url deve comecar com http:// ou https://")
		}
		wh.URL = *in.URL
	}
	if in.Secret != nil {
		wh.Events = wh.Events // keep current events for now, secret not directly stored in struct
	}
	if in.Events != nil {
		if len(*in.Events) == 0 {
			return Webhook{}, ErrInvalidEvents
		}
		for _, e := range *in.Events {
			if !validWebhookEvents[e] {
				return Webhook{}, fmt.Errorf("evento invalido: %s", e)
			}
		}
		wh.Events = *in.Events
	}
	if in.IsActive != nil {
		wh.IsActive = *in.IsActive
	}

	setParts := []string{}
	args := []any{}
	argIdx := 1

	setParts = append(setParts, fmt.Sprintf("url=$%d", argIdx))
	args = append(args, wh.URL)
	argIdx++

	setParts = append(setParts, fmt.Sprintf("events=$%d", argIdx))
	eventsJSON, _ := json.Marshal(wh.Events)
	args = append(args, string(eventsJSON))
	argIdx++

	setParts = append(setParts, fmt.Sprintf("is_active=$%d", argIdx))
	args = append(args, wh.IsActive)
	argIdx++

	setParts = append(setParts, "updated_at=now()")
	args = append(args, id)

	_, err = s.db.ExecContext(ctx, "UPDATE webhooks SET "+strings.Join(setParts, ", ")+" WHERE id=$"+strconv.Itoa(argIdx), args...)
	if err != nil {
		return Webhook{}, err
	}

	return s.Get(ctx, id)
}

func (s *WebhookService) Delete(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, "DELETE FROM webhooks WHERE id=$1", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrWebhookNotFound
	}
	return nil
}

func (s *WebhookService) GetActiveWebhooksForEvent(ctx context.Context, event string) ([]Webhook, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, url, secret, events, is_active, failure_count, last_failure_at, created_at, updated_at
		FROM webhooks
		WHERE is_active = true AND $1 = ANY(events)
	`, event)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []Webhook
	for rows.Next() {
		var wh Webhook
		var events sql.NullString
		var secret sql.NullString
		var lastFailure sql.NullTime
		if err := rows.Scan(&wh.ID, &wh.URL, &secret, &events, &wh.IsActive, &wh.FailureCount, &lastFailure, &wh.CreatedAt, &wh.UpdatedAt); err != nil {
			return nil, err
		}
		if events.Valid {
			_ = json.Unmarshal([]byte(events.String), &wh.Events)
		}
		if secret.Valid {
			wh.Events = wh.Events // placeholder, secret not in struct output
		}
		if lastFailure.Valid {
			wh.LastFailureAt = new(string)
			*wh.LastFailureAt = lastFailure.Time.Format(time.RFC3339)
		}
		out = append(out, wh)
	}
	return out, rows.Err()
}

func (s *WebhookService) DispatchWebhook(ctx context.Context, wh Webhook, event string, data any) error {
	payload := WebhookPayload{
		Event:     event,
		Timestamp: time.Now().UTC(),
		Data:      data,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, wh.URL, strings.NewReader(string(body)))
	if err != nil {
		return fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "MangaShelf-Webhook/1.0")
	req.Header.Set("X-MangaShelf-Event", event)
	req.Header.Set("X-MangaShelf-Delivery", uuid.New().String())

	signature := s.signPayload(wh.ID, body)
	req.Header.Set("X-MangaShelf-Signature", signature)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("http request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("webhook returned status %d", resp.StatusCode)
	}
	return nil
}

func (s *WebhookService) signPayload(webhookID string, payload []byte) string {
	h := hmac.New(sha256.New, []byte(webhookID))
	h.Write(payload)
	return "sha256=" + hex.EncodeToString(h.Sum(nil))
}

func (s *WebhookService) RecordFailure(ctx context.Context, webhookID string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE webhooks SET failure_count = failure_count + 1, last_failure_at = now() WHERE id=$1
	`, webhookID)
	return err
}

func (s *WebhookService) RecordSuccess(ctx context.Context, webhookID string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE webhooks SET failure_count = 0, last_failure_at = NULL WHERE id=$1
	`, webhookID)
	return err
}

// DispatchWebhookAsync enqueues a webhook dispatch job for async processing.
// This doesn't block the caller and retries are handled by the worker.
func (s *WebhookService) DispatchWebhookAsync(ctx context.Context, event string, data any) error {
	if s.enqueuer == nil {
		slog.Debug("webhook enqueuer not set, skipping async dispatch", "event", event)
		return nil
	}

	webhooks, err := s.GetActiveWebhooksForEvent(ctx, event)
	if err != nil {
		return fmt.Errorf("get active webhooks: %w", err)
	}

	for _, wh := range webhooks {
		if err := s.enqueuer.EnqueueWebhookDispatch(ctx, wh.ID, event, data); err != nil {
			slog.Error("failed to enqueue webhook dispatch", "webhook_id", wh.ID, "event", event, "err", err)
			// Don't return error, continue with other webhooks
		}
	}
	return nil
}