package services

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestNaturalCompare(t *testing.T) {
	tests := []struct {
		a      string
		b      string
		expect int
	}{
		{"001", "002", -1},
		{"002", "001", 1},
		{"001", "001_002", -1},
		{"001_002", "002_001", -1},
		{"2", "10", -1},
		{"10", "2", 1},
		{"001.jpg", "001.png", -1},
		{"001_001.jpg", "001_002.jpg", -1},
		{"Capitulo 1", "Capitulo 2", -1},
		{"Cap 1", "Cap 10", -1},
		{"ch1", "ch2", -1},
		{"ch10", "ch2", 1},
		{"ep1", "ep2", -1},
		{"001", "001", 0},
		{"a001", "a002", -1},
		{"file001", "file002", -1},
		{"1", "01", -1},
	}

	for _, tt := range tests {
		t.Run(tt.a+"_vs_"+tt.b, func(t *testing.T) {
			result := naturalCompare(tt.a, tt.b)
			if result != tt.expect {
				t.Errorf("naturalCompare(%q, %q) = %d, want %d", tt.a, tt.b, result, tt.expect)
			}
		})
	}
}

func TestNaturalLess(t *testing.T) {
	tests := []struct {
		a      string
		b      string
		expect bool
	}{
		{"001", "002", true},
		{"002", "001", false},
		{"001", "001_002", true},
		{"001_002", "002_001", true},
		{"2", "10", true},
		{"10", "2", false},
	}

	for _, tt := range tests {
		t.Run(tt.a+"<"+tt.b, func(t *testing.T) {
			result := naturalLess(tt.a, tt.b)
			if result != tt.expect {
				t.Errorf("naturalLess(%q, %q) = %v, want %v", tt.a, tt.b, result, tt.expect)
			}
		})
	}
}

func TestDetectChapterNumber(t *testing.T) {
	tests := []struct {
		name       string
		input      string
		expectNum  int
		expectFound bool
		expectAmbig bool
	}{
		{"Capitulo 1", "Capitulo 1", 1, true, false},
		{"Capítulo 1", "Capítulo 1", 1, true, false},
		{"Cap 1", "Cap 1", 1, true, false},
		{"cap 1", "cap 1", 1, true, false},
		{"chapter 1", "chapter 1", 1, true, false},
		{"Chapter 1", "Chapter 1", 1, true, false},
		{"ch 1", "ch 1", 1, true, false},
		{"ch. 1", "ch. 1", 1, true, false},
		{"ch1", "ch1", 1, true, false},
		{"ep 1", "ep 1", 1, true, false},
		{"ep1", "ep1", 1, true, false},
		{"001", "001", 1, true, false},
		{"001.jpg", "001.jpg", 1, true, false},
		{"001_002", "001_002", 1, true, false},
		{"Capitulo 1.5", "Capitulo 1.5", 1, true, false},
		{"Cap 12", "Cap 12", 12, true, false},
		{"Cap 12#01", "Cap 12#01", 12, true, false},
		{"Cap 1 e Cap 2", "Cap 1 e Cap 2", 1, true, true},
		{"sem numero", "sem numero", 0, false, false},
		{"random", "random", 0, false, false},
		{"cap", "cap", 0, false, false},
		{"chapter", "chapter", 0, false, false},
		{"ch", "ch", 0, false, false},
		{"ep", "ep", 0, false, false},
		{"cap 0", "cap 0", 0, true, false},
		{"cap -1", "cap -1", 0, false, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			num, found, ambig := detectChapterNumber(tt.input)
			if num != tt.expectNum {
				t.Errorf("detectChapterNumber(%q) num = %d, want %d", tt.input, num, tt.expectNum)
			}
			if found != tt.expectFound {
				t.Errorf("detectChapterNumber(%q) found = %v, want %v", tt.input, found, tt.expectFound)
			}
			if ambig != tt.expectAmbig {
				t.Errorf("detectChapterNumber(%q) ambig = %v, want %v", tt.input, ambig, tt.expectAmbig)
			}
		})
	}
}

func TestIsImageExt(t *testing.T) {
	allowed := []string{".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".tiff", ".tif", ".JPG", ".PNG", ".WEBP"}
	disallowed := []string{".txt", ".pdf", ".zip", ".cbz", ".rar", ".7z", ".json", ".xml", "", ".md"}

	for _, ext := range allowed {
		t.Run("allowed_"+ext, func(t *testing.T) {
			if !isImageExt(ext) {
				t.Errorf("isImageExt(%q) = false, want true", ext)
			}
		})
	}

	for _, ext := range disallowed {
		t.Run("disallowed_"+ext, func(t *testing.T) {
			if isImageExt(ext) {
				t.Errorf("isImageExt(%q) = true, want false", ext)
			}
		})
	}
}

func TestJunkDetection(t *testing.T) {
	tests := []struct {
		name     string
		path     string
		isJunk   bool
		reason   string
	}{
		{"DS_Store", "__MACOSX/._.DS_Store", true, "metadados do macOS"},
		{"Thumbs.db", "Thumbs.db", true, "arquivo de sistema"},
		{"desktop.ini", "desktop.ini", true, "arquivo de sistema"},
		{"macosx dir", "__MACOSX/something", true, "metadados do macOS"},
		{"normal jpg", "page001.jpg", false, ""},
		{"normal png", "images/page001.png", false, ""},
		{"webp", "page.webp", false, ""},
		{"path traversal", "../../etc/passwd", true, "path traversal"},
		{"absolute path", "/etc/passwd", true, "path traversal"},
		{"text file", "readme.txt", true, "não é imagem"},
		{"pdf", "document.pdf", true, "não é imagem"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			junk, reason := isJunkEntry(tt.path)
			if junk != tt.isJunk {
				t.Errorf("isJunkEntry(%q) = %v, want %v", tt.path, junk, tt.isJunk)
			}
			if tt.isJunk && reason != tt.reason {
				t.Errorf("isJunkEntry(%q) reason = %q, want %q", tt.path, reason, tt.reason)
			}
		})
	}
}

func TestNormalizedArchiveEntry(t *testing.T) {
	tests := []struct {
		name      string
		path      string
		expectOk  bool
		expectBase string
	}{
		{"normal", "page001.jpg", true, "page001.jpg"},
		{"subdir", "images/page001.jpg", true, "page001.jpg"},
		{"uppercase", "PAGE001.JPG", true, "page001.jpg"},
		{"path traversal", "../../x.jpg", false, ""},
		{"absolute", "/etc/passwd", false, ""},
		{"DS_Store", ".DS_Store", false, ""},
		{"Thumbs.db", "Thumbs.db", false, ""},
		{"macosx", "__MACOSX/._file.jpg", false, ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			base, ok, _ := normalizedArchiveEntry(tt.path)
			if ok != tt.expectOk {
				t.Errorf("normalizedArchiveEntry(%q) ok = %v, want %v", tt.path, ok, tt.expectOk)
			}
			if ok && base != tt.expectBase {
				t.Errorf("normalizedArchiveEntry(%q) base = %q, want %q", tt.path, base, tt.expectBase)
			}
		})
	}
}

func TestPageFromBytes(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 100, 100))
	for y := 0; y < 100; y++ {
		for x := 0; x < 100; x++ {
			img.Set(x, y, color.RGBA{255, 0, 0, 255})
		}
	}

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	jpegData := buf.Bytes()

	buf.Reset()
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	pngData := buf.Bytes()

	tests := []struct {
		name       string
		data       []byte
		ext        string
		expectErr  bool
	}{
		{"valid jpeg", jpegData, ".jpg", false},
		{"valid png", pngData, ".png", false},
		{"invalid", []byte("not an image"), ".jpg", true},
		{"empty", []byte{}, ".jpg", true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p, err := pageFromBytes(tt.data, "test"+tt.ext)
			if tt.expectErr {
				if err == nil {
					t.Error("expected error but got nil")
				}
				return
			}
			if err != nil {
				t.Errorf("pageFromBytes failed: %v", err)
				return
			}
			if p.Width != 100 || p.Height != 100 {
				t.Errorf("dimensions: got %dx%d, want 100x100", p.Width, p.Height)
			}
			if p.Hash == "" {
				t.Error("hash should not be empty")
			}
			if p.Size != int64(len(tt.data)) {
				t.Errorf("size mismatch: got %d, want %d", p.Size, len(tt.data))
			}
			if p.Format == "" {
				t.Error("format should not be empty")
			}
		})
	}
}

func TestContentTypeFor(t *testing.T) {
	tests := []struct {
		name      string
		ext       string
		expectCT  string
	}{
		{"jpg", "test.jpg", "image/jpeg"},
		{"jpeg", "test.jpeg", "image/jpeg"},
		{"png", "test.png", "image/png"},
		{"webp", "test.webp", "image/webp"},
		{"avif", "test.avif", "image/avif"},
		{"gif", "test.gif", "image/gif"},
		{"bmp", "test.bmp", "image/bmp"},
		{"tiff", "test.tiff", "image/tiff"},
		{"tif", "test.tif", "image/tiff"},
		{"unknown", "test.xyz", "application/octet-stream"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			ct := contentTypeFor(tt.ext)
			if ct != tt.expectCT {
				t.Errorf("contentTypeFor(%q) = %q, want %q", tt.ext, ct, tt.expectCT)
			}
		})
	}
}

func TestImageFormatFromExt(t *testing.T) {
	tests := []struct {
		ext       string
		expectFmt string
	}{
		{".jpg", "jpeg"},
		{".jpeg", "jpeg"},
		{".png", "png"},
		{".webp", "webp"},
		{".avif", "avif"},
		{".gif", "gif"},
		{".bmp", "bmp"},
		{".tiff", "tiff"},
		{".tif", "tiff"},
		{".xyz", "unknown"},
	}

	for _, tt := range tests {
		t.Run(tt.ext, func(t *testing.T) {
			fmt := imageFormatFromExt(tt.ext)
			if fmt != tt.expectFmt {
				t.Errorf("imageFormatFromExt(%q) = %q, want %q", tt.ext, fmt, tt.expectFmt)
			}
		})
	}
}

func TestPageStorageKey(t *testing.T) {
	key := pageStorageKey("series123", 5, 3, "abc123hash", "page.jpg")
	expected := "series/series123/chapters/005/0003-abc123hash.jpg"
	if key != expected {
		t.Errorf("pageStorageKey = %q, want %q", key, expected)
	}
}

func TestThumbStorageKey(t *testing.T) {
	key := thumbStorageKey("series123", 5, 3, "abc123hash")
	expected := "series/series123/chapters/005/thumbs/0003-abc123hash.jpg"
	if key != expected {
		t.Errorf("thumbStorageKey = %q, want %q", key, expected)
	}
}