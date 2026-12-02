package services

import (
	"encoding/base64"
	"errors"
	"strings"
	"time"
)

// MaxCursorLength is the maximum allowed length for a pagination cursor.
const MaxCursorLength = 256

// ErrInvalidCursor is returned when a cursor cannot be parsed.
var ErrInvalidCursor = errors.New("cursor invalido")

// ParseCursor decodes a base64 cursor into a timestamp and ID.
// Returns (time, id, true, nil) on success, or (zero, "", false, err) on failure.
func ParseCursor(cursor string) (time.Time, string, bool, error) {
	if cursor == "" {
		return time.Time{}, "", false, nil
	}
	if len(cursor) > MaxCursorLength {
		return time.Time{}, "", false, ErrInvalidCursor
	}
	raw, err := base64.StdEncoding.DecodeString(cursor)
	if err != nil {
		return time.Time{}, "", false, ErrInvalidCursor
	}
	parts := strings.SplitN(string(raw), "|", 2)
	if len(parts) != 2 {
		return time.Time{}, "", false, ErrInvalidCursor
	}
	t, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return time.Time{}, "", false, ErrInvalidCursor
	}
	return t, parts[1], true, nil
}

// EncodeCursor creates a base64 cursor from a timestamp and ID.
func EncodeCursor(t time.Time, id string) string {
	raw := t.UTC().Format(time.RFC3339Nano) + "|" + id
	return base64.StdEncoding.EncodeToString([]byte(raw))
}