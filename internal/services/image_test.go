package services

import (
	"context"
	"strings"
	"testing"

	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/ports"
)

func imgproxyBuilder() *ImageURLBuilder {
	return NewImageURLBuilder(&config.Config{
		ImagePipeline:    "imgproxy",
		ImgproxyBaseURL:  "https://img.example.com",
		ImgproxyKey:      "key",
		ImgproxySalt:     "salt",
		S3Bucket:         "mangashelf",
		S3PublicBaseURL:  "https://s3.example.com/mangashelf",
		APIPublicBaseURL: "https://api.example.com",
	})
}

func testPage() ports.Page {
	return ports.Page{
		StorageKey: "pages/s1/c1/page001.jpg",
		Width:      1200,
		Height:     1800,
		Variant:    "full",
		Access:     "public",
	}
}

func TestSnapWidth(t *testing.T) {
	tests := []struct{ in, want int }{
		{0, 0},
		{-10, 0},
		{100, 240},
		{240, 240},
		{241, 480},
		{720, 720},
		{1000, 1080},
		{1080, 1080},
		{2000, 1920},
		{99999, 1920},
	}
	for _, tc := range tests {
		if got := SnapWidth(tc.in); got != tc.want {
			t.Errorf("SnapWidth(%d) = %d, want %d", tc.in, got, tc.want)
		}
	}
}

func TestBuildSizedImgproxyWebP(t *testing.T) {
	u, err := imgproxyBuilder().BuildSized(context.Background(), testPage(), 1000, "webp")
	if err != nil {
		t.Fatal(err)
	}
	wantPath := "/1080x0/format:webp/insecure/plain/s3://mangashelf/pages/s1/c1/page001.jpg"
	if !strings.Contains(u, wantPath) {
		t.Errorf("url = %q, want contendo %q", u, wantPath)
	}
	if !strings.Contains(u, "expires=") || !strings.Contains(u, "sig=") {
		t.Errorf("url assinada deve ter expires e sig: %q", u)
	}
}

func TestBuildSizedImgproxyOriginalFormat(t *testing.T) {
	u, err := imgproxyBuilder().BuildSized(context.Background(), testPage(), 720, "")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(u, "/720x0/insecure/plain/") || strings.Contains(u, "format:") {
		t.Errorf("url sem format esperado: %q", u)
	}
}

func TestBuildSizedRejectsUnknownFormat(t *testing.T) {
	if _, err := imgproxyBuilder().BuildSized(context.Background(), testPage(), 720, "avif"); err == nil {
		t.Fatal("format avif deve ser rejeitado")
	}
}

func TestBuildSizedStaticFallsBackToOriginal(t *testing.T) {
	b := NewImageURLBuilder(&config.Config{
		ImagePipeline:    "static",
		APIPublicBaseURL: "https://api.example.com",
	})
	u, err := b.BuildSized(context.Background(), testPage(), 1080, "webp")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(u, "/api/pages?key=pages%2Fs1%2Fc1%2Fpage001.jpg") {
		t.Errorf("static sem S3 publico deve servir original via /api/pages: %q", u)
	}
}

func TestBuildVariantUnchanged(t *testing.T) {
	u, err := imgproxyBuilder().Build(context.Background(), testPage(), "large")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(u, "/1200x0/insecure/plain/") {
		t.Errorf("variant large deve seguir 1200x0: %q", u)
	}
}
