package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"time"

	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/ports"
)

type Page struct {
	ID         string `json:"id"`
	ChapterID  string `json:"chapter_id"`
	Number     int    `json:"number"`
	StorageKey string `json:"storage_key"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	CreatedAt  string `json:"created_at"`
}

type PageService struct {
	db *sql.DB
}

func NewPageService(db *sql.DB) *PageService {
	return &PageService{db: db}
}

func (s *PageService) List(ctx context.Context, chapterID string) ([]Page, error) {
	rows, err := s.db.QueryContext(ctx,
		"SELECT id, chapter_id, page_number, storage_key, width, height, created_at FROM chapter_pages WHERE chapter_id=$1 ORDER BY page_number ASC",
		chapterID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []Page
	for rows.Next() {
		var p Page
		if err := rows.Scan(&p.ID, &p.ChapterID, &p.Number, &p.StorageKey, &p.Width, &p.Height, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

type ImageURLBuilder struct {
	cfg *config.Config
}

func NewImageURLBuilder(cfg *config.Config) *ImageURLBuilder {
	return &ImageURLBuilder{cfg: cfg}
}

// variant → largura permitida (imgproxy) ou sufixo (static)
var variantWidth = map[string]int{
	"thumb":    240,
	"medium":   480,
	"full":     800,
	"large":    1200,
	"original": 0,
}

// widthPresets são as larguras oferecidas ao imgproxy; `w` pedido pelo
// cliente é sempre alinhado (snap) para o preset mais próximo acima.
var widthPresets = []int{240, 480, 720, 1080, 1440, 1920}

// SnapWidth alinha a largura pedida ao menor preset >= pedido
// (limitado ao maior preset). w <= 0 retorna 0 (sem redimensionar).
func SnapWidth(w int) int {
	if w <= 0 {
		return 0
	}
	for _, p := range widthPresets {
		if w <= p {
			return p
		}
	}
	return widthPresets[len(widthPresets)-1]
}

func (b *ImageURLBuilder) Build(ctx context.Context, page ports.Page, variant string) (string, error) {
	w, ok := variantWidth[variant]
	if !ok {
		return "", fmt.Errorf("variante nao suportada: %s", variant)
	}

	switch b.cfg.ImagePipeline {
	case "static":
		return b.buildStatic(page, variant, w)
	case "imgproxy":
		// Se nao ha S3 public base URL, o imgproxy nao pode buscar do S3
		// sem credenciais. Usar a API como proxy de imagens.
		if b.cfg.S3PublicBaseURL == "" {
			return b.buildStatic(page, variant, w)
		}
		return b.buildImgproxy(page, w, "")
	default:
		return "", fmt.Errorf("pipeline de imagem invalido: %s", b.cfg.ImagePipeline)
	}
}

// BuildSized monta a URL assinada de uma página com largura (snap para o
// preset) e formato opcionais — dica do cliente mobile (`w`/`format`).
// Sem imgproxy, cai para a URL original via /api/pages (funciona igual).
func (b *ImageURLBuilder) BuildSized(ctx context.Context, page ports.Page, width int, format string) (string, error) {
	if format != "" && format != "webp" {
		return "", fmt.Errorf("formato nao suportado: %s", format)
	}
	switch b.cfg.ImagePipeline {
	case "static":
		return b.buildStatic(page, "full", variantWidth["full"])
	case "imgproxy":
		if b.cfg.S3PublicBaseURL == "" {
			return b.buildStatic(page, "full", variantWidth["full"])
		}
		return b.buildImgproxy(page, SnapWidth(width), format)
	default:
		return "", fmt.Errorf("pipeline de imagem invalido: %s", b.cfg.ImagePipeline)
	}
}

func (b *ImageURLBuilder) buildStatic(page ports.Page, variant string, width int) (string, error) {
	base := b.cfg.S3PublicBaseURL
	if base == "" {
		// Sem CDN/S3 público: servir via proxy da API backend (evita rewrite do Next.js)
		base = b.cfg.APIPublicBaseURL
		if base == "" {
			base = "http://localhost:8080"
		}
		return fmt.Sprintf("%s/api/pages?key=%s&variant=%s", base, url.QueryEscape(page.StorageKey), variant), nil
	}
	// S3/CDN: chave pré-renderizada no upload (modo static gera variantes)
	key := page.StorageKey
	if width > 0 {
		key = variantKey(page.StorageKey, variant, width)
	}
	u, err := url.Parse(base)
	if err != nil {
		return "", err
	}
	u.Path = u.Path + "/" + key
	return u.String(), nil
}

func (b *ImageURLBuilder) buildImgproxy(page ports.Page, width int, format string) (string, error) {
	if b.cfg.ImgproxyBaseURL == "" {
		return "", fmt.Errorf("IMGPROXY_BASE_URL nao definida")
	}

	// imgproxy path: /<width>x0/[format:webp/]insecure/plain/s3://<bucket>/<storage_key>
	// com assinatura HMAC sobre path+expires (expiração curta cobre VIP/early).
	size := fmt.Sprintf("%dx0", width) // 0 = altura automática (proporção mantida)
	opts := ""
	if format == "webp" {
		opts = "/format:webp"
	}
	source := fmt.Sprintf("s3://%s/%s", b.cfg.S3Bucket, page.StorageKey)
	path := fmt.Sprintf("/%s%s/insecure/plain/%s", size, opts, source)

	expires := strconv.FormatInt(time.Now().Add(15*time.Minute).Unix(), 10)
	msg := path + expires

	mac := hmac.New(sha256.New, []byte(b.cfg.ImgproxyKey+b.cfg.ImgproxySalt))
	mac.Write([]byte(msg))
	sig := hex.EncodeToString(mac.Sum(nil))

	u, _ := url.Parse(b.cfg.ImgproxyBaseURL)
	u.Path = u.Path + path
	q := u.Query()
	q.Set("expires", expires)
	q.Set("sig", sig)
	u.RawQuery = q.Encode()
	return u.String(), nil
}

// variantKey monta a chave da variante pré-renderizada (modo static).
func variantKey(storageKey string, variant string, width int) string {
	// storageKey ex.: pages/{series_id}/{chapter_id}/{hash}.jpg
	// variante ex.: pages/{series_id}/{chapter_id}/{hash}.thumb.240w.jpg
	ext := ""
	if i := lastDotIndex(storageKey); i >= 0 {
		ext = storageKey[i:]
		storageKey = storageKey[:i]
	}
	return fmt.Sprintf("%s.%s.%dw%s", storageKey, variant, width, ext)
}

func lastDotIndex(s string) int {
	for i := len(s) - 1; i >= 0; i-- {
		if s[i] == '.' {
			return i
		}
	}
	return -1
}

var _ ports.ImageURLBuilder = (*ImageURLBuilder)(nil)

var _ = errors.New
