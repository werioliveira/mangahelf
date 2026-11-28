package local

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/mangashelf/mangashelf/internal/ports"
)

type Local struct {
	root string
}

func New(root string) *Local { return &Local{root: root} }

func (l *Local) path(key string) string { return filepath.Join(l.root, key) }

func (l *Local) Put(ctx context.Context, key string, r io.Reader, size int64) error {
	p := l.path(key)
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	if _, err := io.Copy(f, r); err != nil {
		return err
	}
	return nil
}

func (l *Local) Get(ctx context.Context, key string) (io.ReadSeekCloser, error) {
	return os.Open(l.path(key))
}

func (l *Local) Delete(ctx context.Context, key string) error {
	return os.Remove(l.path(key))
}

func (l *Local) Presign(ctx context.Context, key string, op ports.Op, ttl time.Duration) (string, error) {
	return "file://" + l.path(key), nil
}

func (l *Local) List(ctx context.Context, prefix string) ([]ports.ObjectInfo, error) {
	var out []ports.ObjectInfo
	err := filepath.Walk(l.root, func(p string, fi os.FileInfo, err error) error {
		if err != nil || fi.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(l.root, p)
		if err != nil {
			return nil
		}
		if prefix == "" || len(rel) >= len(prefix) && rel[:len(prefix)] == prefix {
			out = append(out, ports.ObjectInfo{Key: rel, Size: fi.Size(), ModTime: fi.ModTime()})
		}
		return nil
	})
	return out, err
}

func (l *Local) Stat(ctx context.Context, key string) (ports.ObjectInfo, error) {
	fi, err := os.Stat(l.path(key))
	if err != nil {
		return ports.ObjectInfo{}, err
	}
	return ports.ObjectInfo{
		Key:     key,
		Size:    fi.Size(),
		ETag:    "",
		ModTime: fi.ModTime(),
	}, nil
}

func (l *Local) Head(ctx context.Context, key string) (ports.ObjectInfo, error) {
	return l.Stat(ctx, key)
}

func (l *Local) Copy(ctx context.Context, srcKey, dstKey string) error {
	data, err := os.ReadFile(l.path(srcKey))
	if err != nil {
		return err
	}
	return os.WriteFile(l.path(dstKey), data, 0o600)
}

func (l *Local) DeletePrefix(ctx context.Context, prefix string) error {
	return filepath.Walk(l.root, func(p string, fi os.FileInfo, err error) error {
		if err != nil || fi.IsDir() {
			return nil
		}
		rel, _ := filepath.Rel(l.root, p)
		if prefix == "" || (len(rel) >= len(prefix) && rel[:len(prefix)] == prefix) {
			os.Remove(p)
		}
		return nil
	})
}

func (l *Local) CreateMultipart(ctx context.Context, key string) (string, error) {
	return "", errors.New("multipart not supported by local storage")
}

func (l *Local) PresignPutPart(ctx context.Context, key, uploadID string, partNumber int32, ttl time.Duration) (string, error) {
	return "", errors.New("multipart not supported by local storage")
}

func (l *Local) CompleteMultipart(ctx context.Context, key, uploadID string, parts []ports.CompletedPart) error {
	return errors.New("multipart not supported by local storage")
}

func (l *Local) AbortMultipart(ctx context.Context, key, uploadID string) error {
	return errors.New("multipart not supported by local storage")
}

var _ ports.MultipartStorage = (*Local)(nil)
