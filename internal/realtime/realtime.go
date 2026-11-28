package realtime

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"

	"github.com/redis/go-redis/v9"
)

type Event struct {
	Item  map[string]any `json:"item,omitempty"`
	Batch map[string]any `json:"batch,omitempty"`
}

type Broadcaster interface {
	Publish(ctx context.Context, channel string, ev Event) error
	Subscribe(ctx context.Context, channel string) (<-chan Event, func(), error)
}

type LocalBroadcaster struct {
	mu   sync.RWMutex
	subs map[string]map[chan Event]struct{}
}

func NewLocal() *LocalBroadcaster {
	return &LocalBroadcaster{subs: make(map[string]map[chan Event]struct{})}
}

func (l *LocalBroadcaster) Publish(ctx context.Context, channel string, ev Event) error {
	l.mu.RLock()
	defer l.mu.RUnlock()
	for ch := range l.subs[channel] {
		select {
		case ch <- ev:
		default:
		}
	}
	return nil
}

func (l *LocalBroadcaster) Subscribe(ctx context.Context, channel string) (<-chan Event, func(), error) {
	ch := make(chan Event, 64)
	l.mu.Lock()
	if l.subs[channel] == nil {
		l.subs[channel] = make(map[chan Event]struct{})
	}
	l.subs[channel][ch] = struct{}{}
	l.mu.Unlock()
	cancel := func() {
		l.mu.Lock()
		delete(l.subs[channel], ch)
		l.mu.Unlock()
		close(ch)
	}
	return ch, cancel, nil
}

type RedisBroadcaster struct {
	client *redis.Client
}

func NewRedis(addr string) *RedisBroadcaster {
	return &RedisBroadcaster{client: redis.NewClient(&redis.Options{Addr: addr})}
}

func (r *RedisBroadcaster) Publish(ctx context.Context, channel string, ev Event) error {
	b, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	return r.client.Publish(ctx, channel, b).Err()
}

func (r *RedisBroadcaster) Subscribe(ctx context.Context, channel string) (<-chan Event, func(), error) {
	pubsub := r.client.Subscribe(ctx, channel)
	ch := make(chan Event, 64)
	go func() {
		defer pubsub.Close()
		for msg := range pubsub.Channel() {
			var ev Event
			if err := json.Unmarshal([]byte(msg.Payload), &ev); err != nil {
				continue
			}
			select {
			case ch <- ev:
			case <-ctx.Done():
				return
			}
		}
	}()
	cancel := func() { pubsub.Close() }
	return ch, cancel, nil
}

var _ Broadcaster = (*LocalBroadcaster)(nil)
var _ Broadcaster = (*RedisBroadcaster)(nil)

func ChannelForBatch(id string) string {
	return fmt.Sprintf("upload:batch:%s", id)
}
