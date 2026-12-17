package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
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
	cfg          *config.Config
	settingSvc   *SettingService
	imagePipeline string // resolvido dinamicamente: banco > env
}

func NewImageURLBuilder(cfg *config.Config, settingSvc *SettingService) *ImageURLBuilder {
	return &ImageURLBuilder{
		cfg:           cfg,
		settingSvc:    settingSvc,
		imagePipeline: cfg.ImagePipeline,
	}
}

// resolvePipeline retorna o pipeline de imagem vigente: prioriza a config
// "image_pipeline" armazenada no banco de dados, caindo para o valor da
// variavel de ambiente IMAGE_PIPELINE quando nao houver override no banco.
func (b *ImageURLBuilder) resolvePipeline(ctx context.Context) string {
	if b.settingSvc != nil {
		if v, ok, err := b.settingSvc.GetString(ctx, "image_pipeline"); err == nil && ok && v != "" {
			return v
		}
	}
	return b.cfg.ImagePipeline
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

	pipeline := b.resolvePipeline(ctx)

	switch pipeline {
	case "static":
		return b.buildStatic(page, variant, w)
	case "imgproxy":
		// imgproxy acessa o S3 com suas proprias credenciais
		// (IMGPROXY_S3_* / IAM) no modo insecure/plain/s3://.
		// Nao e necessario S3_PUBLIC_BASE_URL para esse modo.
		return b.buildImgproxy(page, w, "")
	case "direct":
		// Direto via backend API proxy (/api/pages?key=...&variant=...)
		// O backend faz o streaming do S3/storage.
		return b.buildDirect(page, variant)
	default:
		return "", fmt.Errorf("pipeline de imagem invalido: %s", pipeline)
	}
}

// BuildSized monta a URL assinada de uma página com largura (snap para o
// preset) e formato opcionais — dica do cliente mobile (`w`/`format`).
// Sem imgproxy, cai para a URL original via /api/pages (funciona igual).
func (b *ImageURLBuilder) BuildSized(ctx context.Context, page ports.Page, width int, format string) (string, error) {
	if format != "" && format != "webp" {
		return "", fmt.Errorf("formato nao suportado: %s", format)
	}
	pipeline := b.resolvePipeline(ctx)
	switch pipeline {
	case "static":
		return b.buildStatic(page, "full", variantWidth["full"])
	case "imgproxy":
		// imgproxy acessa o S3 com suas proprias credenciais
		// (IMGPROXY_S3_* / IAM) no modo insecure/plain/s3://.
		// Nao e necessario S3_PUBLIC_BASE_URL para esse modo.
		return b.buildImgproxy(page, SnapWidth(width), format)
	case "direct":
		// Direto via backend API proxy
		return b.buildDirect(page, "full")
	default:
		return "", fmt.Errorf("pipeline de imagem invalido: %s", pipeline)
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

	// imgproxy signed URL format: /signature/processing/plain/source@format?expires=timestamp
	// A assinatura e HMAC-SHA256(key, salt + path + expires) em URL-safe Base64
	// O path a assinar: processing/plain/source@format (sem barra inicial)
	// Usa formato rs:fill:WIDTH:0 para redimensionamento, rs:auto para original
	var size string
	if width <= 0 {
		size = "rs:auto"
	} else {
		size = fmt.Sprintf("rs:fill:%d:0", width)
	}
	source := fmt.Sprintf("s3://%s/%s", b.cfg.S3Bucket, page.StorageKey)
	formatSuffix := ""
	if format == "webp" {
		formatSuffix = "@webp"
	}
	// Path sem assinatura (o que sera assinado) - sem barra inicial
	path := fmt.Sprintf("%s/plain/%s%s", size, source, formatSuffix)

	expires := strconv.FormatInt(time.Now().Add(15*time.Minute).Unix(), 10)

	keyBytes, err := hex.DecodeString(b.cfg.ImgproxyKey)
	if err != nil {
		return "", fmt.Errorf("chave imgproxy invalida: %w", err)
	}
	saltBytes, err := hex.DecodeString(b.cfg.ImgproxySalt)
	if err != nil {
		return "", fmt.Errorf("salt imgproxy invalido: %w", err)
	}

	// Mensagem para assinar: salt_bytes + path + expires
	msg := make([]byte, len(saltBytes)+len(path)+len(expires))
	copy(msg, saltBytes)
	copy(msg[len(saltBytes):], path)
	copy(msg[len(saltBytes)+len(path):], expires)

	mac := hmac.New(sha256.New, keyBytes)
	mac.Write(msg)
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))

	// URL final: base_url + /signature + path + ?expires=timestamp
	u, _ := url.Parse(b.cfg.ImgproxyBaseURL)
	u.Path = u.Path + "/" + sig + "/" + path
	q := u.Query()
	q.Set("expires", expires)
	u.RawQuery = q.Encode()
	return u.String(), nil
}

// buildDirect monta a URL para o proxy direto do backend (/api/pages).
// O backend faz o streaming do storage (S3/local) e aplica controle de acesso.
func (b *ImageURLBuilder) buildDirect(page ports.Page, variant string) (string, error) {
	base := b.cfg.APIPublicBaseURL
	if base == "" {
		base = "http://localhost:8082"
	}
	return fmt.Sprintf("%s/api/pages?key=%s&variant=%s", base, url.QueryEscape(page.StorageKey), variant), nil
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
