package services

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"golang.org/x/image/webp"

	"github.com/mangashelf/mangashelf/internal/ports"
	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

type sqlDB interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	BeginTx(ctx context.Context, opts *sql.TxOptions) (*sql.Tx, error)
}

const (
	uploadMaxZipFiles        = 2000
	uploadMaxUnpacked        = uint64(2 * 1024 * 1024 * 1024) // 2 GB
	uploadMaxZipRatio        = 1000
	uploadMaxArchiveEntry    = uint64(100 * 1024 * 1024) // 100 MB por entrada
	uploadMaxPageTotalPixels = 100 * 1024 * 1024         // 100 MP
	uploadMaxPageDimension   = 65535
	uploadThumbMaxPixels     = 400
	uploadThumbJPEGQuality   = 82
)

var uploadChapterNumberRe = regexp.MustCompile(`(?i)(?:cap(?:[íi]tulo)?|chapter|ch|ep)[\s.#]+(\d+(?:\.\d+)?)`)

var uploadJunkNames = map[string]bool{
	"__macosx":    true,
	".ds_store":   true,
	"thumbs.db":   true,
	"desktop.ini": true,
}

type uploadItemInfo struct {
	ID           string
	BatchID      string
	OriginalName string
	ItemType     string
	StorageKey   string
	SizeBytes    int64
	Status       string
	ChapterID    string
}

type uploadBatchInfo struct {
	ID       string
	SeriesID string
	Status   string
}

type uploadPageInfo struct {
	Name        string
	ContentType string
	Width       int
	Height      int
	Data        []byte
	Hash        string
	Size        int64
	ThumbData   []byte
	ThumbHash   string
	ThumbSize   int64
	ThumbWidth  int
	ThumbHeight int
	Warning     string
	Format      string
}

type skippedEntry struct {
	Name   string
	Reason string
}

// ProcessItem processa um item de upload síncronamente: baixa do staging,
// extrai imagens, valida, detecta número do capítulo, grava capítulo e páginas,
// e marca o item como pronto. Idempotente por upload_item_id.
func ProcessItem(db sqlDB, st ports.MultipartStorage, itemID string) error {
	ctx := context.Background()

	item, batch, err := loadItem(db, itemID)
	if err != nil {
		return fmt.Errorf("carregar item: %w", err)
	}

	if item.Status == "ready" && item.ChapterID != "" {
		slog.Info("item já processado, pulando", "item_id", itemID)
		return nil
	}

	if err := transitionItemStatus(db, item.ID, uploadstate.ItemProcessing); err != nil {
		return fmt.Errorf("marcar processando: %w", err)
	}
	setHeartbeat(db, item.ID)

	rc, err := st.Get(ctx, item.StorageKey)
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("baixar staging: %w", err)
	}
	defer rc.Close()

	tmp, err := os.CreateTemp("", "mangashelf-ingest-*")
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("criar arquivo temporario: %w", err)
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)

	h := sha256.New()
	if _, err := io.Copy(tmp, io.TeeReader(rc, h)); err != nil {
		tmp.Close()
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("baixar staging: %w", err)
	}
	if err := tmp.Close(); err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("fechar arquivo temporario: %w", err)
	}
	fileHash := hex.EncodeToString(h.Sum(nil))

	tmpFile, err := os.Open(tmpPath)
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("reabrir arquivo temporario: %w", err)
	}
	defer tmpFile.Close()

	fi, err := tmpFile.Stat()
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("stat arquivo temporario: %w", err)
	}

	result, err := extractImagesStreaming(tmpFile, fi.Size(), item.OriginalName, item.ItemType, item.StorageKey)
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("extrair imagens: %w", err)
	}
	pages := result.Pages
	if len(pages) == 0 {
		_ = markFailed(db, item.ID, "arquivo sem imagens válidas")
		return errors.New("arquivo sem imagens válidas")
	}
	setPagesTotal(db, item.ID, len(pages))

	for i := range pages {
		pages[i].Hash = fileHash
	}

	number := result.Number
	used := false
	conflict := false
	if number <= 0 {
		number = nextFreeChapterNumber(db, batch.SeriesID, 1)
	} else {
		used = true
		if isUsed, err := chapterNumberUsed(db, batch.SeriesID, number); err != nil {
			_ = markFailed(db, item.ID, err.Error())
			return err
		} else if isUsed {
			number = nextFreeChapterNumber(db, batch.SeriesID, number+1)
			conflict = true
		}
	}

	title := "Capítulo " + strconv.Itoa(number)
	if result.Ambiguous {
		title += " (revisar)"
	} else if conflict {
		title = fmt.Sprintf("Capítulo %d (número duplicado - renumerado)", number)
	} else if !used && result.Number <= 0 {
		title = "Capítulo " + strconv.Itoa(number) + " (número não detectado)"
	}

	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("iniciar transação: %w", err)
	}
	defer tx.Rollback()

	var chapterID string
	state := "needs_review"
	firstKey := pageStorageKey(batch.SeriesID, number, 1, pages[0].Hash, pages[0].Name)
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO chapters (series_id, number, title, state, access, storage_key, upload_item_id, has_conflict, number_ambiguous, updated_at)
		 VALUES ($1, $2, $3, $4, 'public', $5, $6, $7, $8, now())
		 RETURNING id`,
		batch.SeriesID, number, title, state, firstKey, item.ID, conflict, result.Ambiguous,
	).Scan(&chapterID); err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("criar capítulo: %w", err)
	}

	if item.ChapterID != "" && item.ChapterID != chapterID {
		tx.ExecContext(ctx, `DELETE FROM chapter_pages WHERE chapter_id=$1`, item.ChapterID)
		tx.ExecContext(ctx, `DELETE FROM chapters WHERE id=$1`, item.ChapterID)
	}

	var warnMsgs []string
	warnMsgs = append(warnMsgs, result.Warnings...)
	for _, skip := range result.Skipped {
		warnMsgs = append(warnMsgs, fmt.Sprintf("ignorado: %s (%s)", skip.Name, skip.Reason))
	}
	for i, p := range pages {
		if p.Warning != "" {
			warnMsgs = append(warnMsgs, fmt.Sprintf("página %d (%s): %s", i+1, p.Name, p.Warning))
		}
		key := pageStorageKey(batch.SeriesID, number, i+1, p.Hash, p.Name)
		if err := st.Put(ctx, key, strings.NewReader(string(p.Data)), p.Size); err != nil {
			_ = markFailed(db, item.ID, err.Error())
			return fmt.Errorf("enviar página %d: %w", i+1, err)
		}
		thumbKey := thumbStorageKey(batch.SeriesID, number, i+1, p.ThumbHash)
		if p.ThumbData != nil {
			if err := st.Put(ctx, thumbKey, strings.NewReader(string(p.ThumbData)), p.ThumbSize); err != nil {
				_ = markFailed(db, item.ID, err.Error())
				return fmt.Errorf("enviar miniatura %d: %w", i+1, err)
			}
		}
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO chapter_pages (chapter_id, page_number, storage_key, content_hash, content_type, size_bytes, width, height)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			chapterID, i+1, key, p.Hash, p.ContentType, p.Size, p.Width, p.Height,
		); err != nil {
			_ = markFailed(db, item.ID, err.Error())
			return fmt.Errorf("gravar página %d: %w", i+1, err)
		}
		setPagesDone(db, item.ID, i+1)
	}

	warningStr := ""
	if len(warnMsgs) > 0 {
		warningStr = strings.Join(warnMsgs, "; ")
	}

	if err := updateItemFinalStatus(tx, item.ID, chapterID, warningStr); err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("atualizar item: %w", err)
	}

	if err := tx.Commit(); err != nil {
		_ = markFailed(db, item.ID, err.Error())
		return fmt.Errorf("commit: %w", err)
	}

	if err := finalizeBatchIfAllReady(db, batch.ID); err != nil {
		slog.Error("falha ao finalizar lote", "batch", batch.ID, "err", err)
	}

	slog.Info("item processado com sucesso", "item_id", itemID, "chapter_id", chapterID, "pages", len(pages))
	return nil
}

func updateItemFinalStatus(tx *sql.Tx, itemID, chapterID, warning string) error {
	ctx := context.Background()
	if warning != "" {
		_, err := tx.ExecContext(ctx,
			`UPDATE upload_items SET status='ready', chapter_id=$1, warning=$2, updated_at=now() WHERE id=$3`,
			chapterID, warning, itemID,
		)
		return err
	}
	_, err := tx.ExecContext(ctx,
		`UPDATE upload_items SET status='ready', chapter_id=$1, updated_at=now() WHERE id=$2`,
		chapterID, itemID,
	)
	return err
}

func finalizeBatchIfAllReady(db sqlDB, batchID string) error {
	ctx := context.Background()
	var total, ready int
	if err := db.QueryRowContext(ctx,
		`SELECT COUNT(*), COUNT(*) FILTER (WHERE status='ready') FROM upload_items WHERE batch_id=$1`,
		batchID).Scan(&total, &ready); err != nil {
		return err
	}
	if total == 0 || total != ready {
		return nil
	}
	var current string
	if err := db.QueryRowContext(ctx,
		`SELECT status FROM upload_batches WHERE id=$1`, batchID).Scan(&current); err != nil {
		return err
	}
	if current == "review" || current == "published" || current == "failed" {
		return nil
	}
	_, err := db.ExecContext(ctx,
		`UPDATE upload_batches SET status='review', updated_at=now() WHERE id=$1`, batchID)
	return err
}

func loadItem(db sqlDB, itemID string) (uploadItemInfo, uploadBatchInfo, error) {
	ctx := context.Background()
	var item uploadItemInfo
	var batch uploadBatchInfo
	var chapterID *string
	err := db.QueryRowContext(ctx,
		`SELECT i.id, i.batch_id, i.original_name, i.item_type, i.storage_key, i.size_bytes, i.status,
		       i.chapter_id, b.series_id, b.status
		 FROM upload_items i
		 JOIN upload_batches b ON b.id = i.batch_id
		 WHERE i.id=$1`,
		itemID,
	).Scan(&item.ID, &item.BatchID, &item.OriginalName, &item.ItemType, &item.StorageKey, &item.SizeBytes, &item.Status, &chapterID, &batch.SeriesID, &batch.Status)
	if err != nil {
		return item, batch, err
	}
	if chapterID != nil {
		item.ChapterID = *chapterID
	}
	batch.ID = item.BatchID
	return item, batch, nil
}

func transitionItemStatus(db sqlDB, itemID string, to uploadstate.ItemState) error {
	ctx := context.Background()
	_, err := db.ExecContext(ctx, `UPDATE upload_items SET status=$1, updated_at=now() WHERE id=$2`, string(to), itemID)
	return err
}

func markFailed(db sqlDB, itemID, message string) error {
	ctx := context.Background()
	_, err := db.ExecContext(ctx, `UPDATE upload_items SET status='failed', error_code='PROCESSING_ERROR', error_message=$1, updated_at=now() WHERE id=$2`, message, itemID)
	return err
}

// setHeartbeat registra que o worker ainda está vivo processando o item.
func setHeartbeat(db sqlDB, itemID string) {
	ctx := context.Background()
	_, _ = db.ExecContext(ctx, `UPDATE upload_items SET heartbeat_at=now() WHERE id=$1`, itemID)
}

// setPagesTotal informa o total de páginas extraídas (chamada após extração).
func setPagesTotal(db sqlDB, itemID string, total int) {
	ctx := context.Background()
	_, _ = db.ExecContext(ctx, `UPDATE upload_items SET pages_total=$1, heartbeat_at=now() WHERE id=$2`, total, itemID)
}

// setPagesDone incrementa o contador de páginas já gravadas.
func setPagesDone(db sqlDB, itemID string, done int) {
	ctx := context.Background()
	_, _ = db.ExecContext(ctx, `UPDATE upload_items SET pages_done=$1, heartbeat_at=now() WHERE id=$2`, done, itemID)
}

func chapterNumberUsed(db sqlDB, seriesID string, number int) (bool, error) {
	ctx := context.Background()
	var cnt int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM chapters WHERE series_id=$1 AND number=$2`, seriesID, number).Scan(&cnt); err != nil {
		return false, err
	}
	return cnt > 0, nil
}

func nextFreeChapterNumber(db sqlDB, seriesID string, start int) int {
	ctx := context.Background()
	number := start
	for {
		var cnt int
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM chapters WHERE series_id=$1 AND number=$2`, seriesID, number).Scan(&cnt); err != nil {
			return number
		}
		if cnt == 0 {
			return number
		}
		number++
	}
}

type zipExtractResult struct {
	Pages     []uploadPageInfo
	Number    int
	Ambiguous bool
	Warnings  []string
	Skipped   []skippedEntry
}

func extractImagesStreaming(file *os.File, fileSize int64, originalName string, itemType string, storageKey string) (zipExtractResult, error) {
	ext := strings.ToLower(filepath.Ext(originalName))

	isZip := ext == ".zip" || ext == ".cbz" ||
		(itemType == "archive")

	if isZip {
		return extractZipStreaming(file, fileSize, originalName, storageKey)
	}

	p, err := pageFromBytesAtOffset(file, 0, fileSize, originalName)
	if err != nil {
		return zipExtractResult{}, err
	}
	num, _, ambiguous := detectChapterNumber(strings.TrimSuffix(originalName, ext))
	return zipExtractResult{
		Pages:     []uploadPageInfo{*p},
		Number:    num,
		Ambiguous: ambiguous,
		Warnings:  nil,
		Skipped:   nil,
	}, nil
}

func pageFromBytesAtOffset(file *os.File, offset int64, size int64, originalName string) (*uploadPageInfo, error) {
	ext := strings.ToLower(filepath.Ext(originalName))

	var cfg image.Config
	var err error
	sectionReader := io.NewSectionReader(file, offset, size)
	switch ext {
	case ".webp":
		cfg, err = webp.DecodeConfig(sectionReader)
	default:
		cfg, _, err = image.DecodeConfig(sectionReader)
	}
	if err != nil {
		if ext == ".avif" {
			return nil, fmt.Errorf("formato não suportado: %s (arquivo: %s)", ext, originalName)
		}
		return nil, fmt.Errorf("imagem inválida: %w", err)
	}
	if cfg.Width <= 0 || cfg.Height <= 0 {
		return nil, errors.New("imagem sem dimensões válidas")
	}
	if cfg.Width > uploadMaxPageDimension || cfg.Height > uploadMaxPageDimension {
		return nil, fmt.Errorf("dimensão excede o limite de %dx%d (arquivo: %s)", uploadMaxPageDimension, uploadMaxPageDimension, originalName)
	}
	if cfg.Width*cfg.Height > uploadMaxPageTotalPixels {
		return nil, fmt.Errorf("total de pixels excede o limite de %d MP (arquivo: %s)", uploadMaxPageTotalPixels/1024/1024, originalName)
	}

	ct := contentTypeFor(originalName)
	format := imageFormatFromExt(ext)

	sectionReader = io.NewSectionReader(file, offset, size)
	data, err := io.ReadAll(sectionReader)
	if err != nil {
		return nil, fmt.Errorf("ler dados da imagem: %w", err)
	}

	thumb := makeThumb(data, ct)

	hash := sha256.Sum256(data)
	p := &uploadPageInfo{
		Name:        originalName,
		ContentType: ct,
		Width:       cfg.Width,
		Height:      cfg.Height,
		Data:        data,
		Hash:        hex.EncodeToString(hash[:]),
		Size:        int64(len(data)),
		Format:      format,
	}
	if thumb != nil {
		th := sha256.Sum256(thumb)
		p.ThumbData = thumb
		p.ThumbHash = hex.EncodeToString(th[:])
		p.ThumbSize = int64(len(thumb))
		p.ThumbWidth, p.ThumbHeight = thumbDims(thumb)
	}
	return p, nil
}

func makeThumb(data []byte, contentType string) []byte {
	ext := strings.ToLower(filepath.Ext(contentType))
	if ext == "" {
		switch contentType {
		case "image/webp":
			ext = ".webp"
		case "image/avif":
			return nil
		}
	}
	var img image.Image
	var err error
	switch ext {
	case ".webp":
		img, err = webp.Decode(bytes.NewReader(data))
	default:
		img, _, err = image.Decode(bytes.NewReader(data))
	}
	if err != nil {
		return nil
	}
	w, h := img.Bounds().Dx(), img.Bounds().Dy()
	if w <= uploadThumbMaxPixels && h <= uploadThumbMaxPixels {
		return encodeJPEG(img, w, h)
	}
	var scale float64
	if w > h {
		scale = float64(uploadThumbMaxPixels) / float64(w)
	} else {
		scale = float64(uploadThumbMaxPixels) / float64(h)
	}
	nw := int(math.Round(float64(w) * scale))
	nh := int(math.Round(float64(h) * scale))
	dst := image.NewNRGBA(image.Rectangle{Max: image.Point{X: nw, Y: nh}})
	for y := 0; y < nh; y++ {
		for x := 0; x < nw; x++ {
			sx0 := int(float64(x) / scale)
			sy0 := int(float64(y) / scale)
			sx1 := int(math.Min(float64(x+1)/scale, float64(w)))
			sy1 := int(math.Min(float64(y+1)/scale, float64(h)))
			r, g, b, a := 0, 0, 0, 0
			for yy := sy0; yy < sy1; yy++ {
				for xx := sx0; xx < sx1; xx++ {
					cr, cg, cb, ca := img.At(xx, yy).RGBA()
					r += int(cr >> 8)
					g += int(cg >> 8)
					b += int(cb >> 8)
					a += int(ca >> 8)
				}
			}
			npix := (sx1 - sx0) * (sy1 - sy0)
			if npix == 0 {
				npix = 1
			}
			dst.Set(x, y, color.NRGBA{uint8(r / npix), uint8(g / npix), uint8(b / npix), uint8(a / npix)})
		}
	}
	return encodeJPEG(dst, nw, nh)
}

func encodeJPEG(img image.Image, w, h int) []byte {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: uploadThumbJPEGQuality}); err != nil {
		return nil
	}
	return buf.Bytes()
}

func thumbDims(data []byte) (int, int) {
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		img, err = webp.Decode(bytes.NewReader(data))
		if err != nil {
			return 0, 0
		}
	}
	b := img.Bounds()
	return b.Dx(), b.Dy()
}

func contentTypeFor(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".avif":
		return "image/avif"
	case ".gif":
		return "image/gif"
	case ".bmp":
		return "image/bmp"
	case ".tiff", ".tif":
		return "image/tiff"
	}
	return "application/octet-stream"
}

func imageFormatFromExt(ext string) string {
	switch ext {
	case ".jpg", ".jpeg":
		return "jpeg"
	case ".png":
		return "png"
	case ".webp":
		return "webp"
	case ".avif":
		return "avif"
	case ".gif":
		return "gif"
	case ".bmp":
		return "bmp"
	case ".tiff", ".tif":
		return "tiff"
	}
	return "unknown"
}

func isJunkEntry(name string) (bool, string) {
	cleanName := filepath.ToSlash(filepath.Clean(name))
	base := strings.ToLower(filepath.Base(cleanName))

	if base == ".ds_store" || base == "thumbs.db" || base == "desktop.ini" {
		return true, "arquivo de sistema"
	}
	if strings.HasPrefix(cleanName, "__MACOSX/") || strings.HasPrefix(cleanName, "__macosx/") {
		return true, "metadados do macOS"
	}
	if strings.Contains(cleanName, "..") || strings.HasPrefix(cleanName, "/") {
		return true, "path traversal"
	}
	ext := strings.ToLower(filepath.Ext(cleanName))
	if !isImageExt(ext) {
		return true, "não é imagem"
	}
	return false, ""
}

func normalizedArchiveEntry(name string) (string, bool, string) {
	name = filepath.ToSlash(filepath.Clean(name))
	if strings.HasPrefix(name, "/") || strings.Contains(name, "..") {
		return "", false, "path traversal"
	}
	base := strings.ToLower(filepath.Base(name))
	if junk, reason := isJunkEntry(name); junk {
		return "", false, reason
	}
	ext := strings.ToLower(filepath.Ext(name))
	if !isImageExt(ext) {
		return "", false, "extensão não suportada"
	}
	return base, true, ""
}

func extractZipStreaming(file *os.File, fileSize int64, originalName string, storageKey string) (zipExtractResult, error) {
	reader, err := zip.NewReader(file, fileSize)
	if err != nil {
		return zipExtractResult{}, err
	}

	var files []namedData
	totalFiles := 0
	unpacked := uint64(0)
	var warnings []string
	var skipped []skippedEntry

	for _, f := range reader.File {
		totalFiles++
		if f.Flags&0x1 != 0 {
			return zipExtractResult{}, errors.New("arquivo com senha não suportado")
		}
		normalizedName, ok, reason := normalizedArchiveEntry(f.Name)
		if !ok {
			skipped = append(skipped, skippedEntry{Name: f.Name, Reason: reason})
			continue
		}

		rc, err := f.Open()
		if err != nil {
			skipped = append(skipped, skippedEntry{Name: f.Name, Reason: fmt.Sprintf("não pôde abrir: %v", err)})
			continue
		}

		content, err := io.ReadAll(io.LimitReader(rc, int64(uploadMaxArchiveEntry)+1))
		rc.Close()
		if err != nil {
			skipped = append(skipped, skippedEntry{Name: f.Name, Reason: fmt.Sprintf("falha ao ler: %v", err)})
			continue
		}

		if uint64(len(content)) > uploadMaxArchiveEntry {
			skipped = append(skipped, skippedEntry{Name: f.Name, Reason: fmt.Sprintf("entrada excede limite de %d MB", uploadMaxArchiveEntry/1024/1024)})
			continue
		}

		unpacked += uint64(len(content))
		if unpacked > uploadMaxUnpacked {
			return zipExtractResult{}, errors.New("limite de tamanho descompactado excedido (zip bomb)")
		}
		if len(files) >= uploadMaxZipFiles {
			return zipExtractResult{}, errors.New("limite de arquivos excedido")
		}

		files = append(files, namedData{name: normalizedName, data: content})
	}

	slog.Info("zip extraído", "storageKey", storageKey, "totalFiles", totalFiles, "imageFiles", len(files), "unpacked", unpacked, "skipped", len(skipped))

	if fileSize > 0 && unpacked > 0 && unpacked/uint64(fileSize) > uploadMaxZipRatio {
		return zipExtractResult{}, errors.New("taxa de compressão suspeita (zip bomb)")
	}

	sort.Slice(files, func(i, j int) bool { return naturalLess(files[i].name, files[j].name) })

	ambiguous := false
	// Prioriza o número detectado no nome do arquivo enviado (.cbz/.zip);
	// nomes internos das imagens só entram como fallback quando o nome do
	// arquivo não traz número algum.
	chapterNum, _, amb := detectChapterNumber(originalName)
	if amb {
		ambiguous = true
	}
	var pages []uploadPageInfo
	for i, fd := range files {
		p, err := pageFromBytes(fd.data, fd.name)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("não pôde decodificar %s: %v", fd.name, err.Error()))
			continue
		}
		if chapterNum == 0 {
			base := strings.TrimSuffix(fd.name, filepath.Ext(fd.name))
			n, found, a := detectChapterNumber(base)
			if found {
				if chapterNum != 0 && chapterNum != n {
					ambiguous = true
				}
				chapterNum = n
			}
			if a {
				ambiguous = true
			}
		}
		if p.Warning != "" {
			warnings = append(warnings, p.Warning)
		}

		ext := filepath.Ext(fd.name)
		p.Name = fmt.Sprintf("%04d%s", i+1, ext)

		pages = append(pages, *p)
	}

	if len(pages) == 0 {
		return zipExtractResult{}, errors.New("zip sem imagens válidas")
	}
	return zipExtractResult{
		Pages:     pages,
		Number:    chapterNum,
		Ambiguous: ambiguous,
		Warnings:  warnings,
		Skipped:   skipped,
	}, nil
}

func pageFromBytes(data []byte, originalName string) (*uploadPageInfo, error) {
	ext := strings.ToLower(filepath.Ext(originalName))

	var cfg image.Config
	var err error
	switch ext {
	case ".webp":
		cfg, err = webp.DecodeConfig(bytes.NewReader(data))
	default:
		cfg, _, err = image.DecodeConfig(bytes.NewReader(data))
	}
	if err != nil {
		if ext == ".avif" {
			return nil, fmt.Errorf("formato não suportado: %s (arquivo: %s)", ext, originalName)
		}
		return nil, fmt.Errorf("imagem inválida: %w", err)
	}
	if cfg.Width <= 0 || cfg.Height <= 0 {
		return nil, errors.New("imagem sem dimensões válidas")
	}
	if cfg.Width > uploadMaxPageDimension || cfg.Height > uploadMaxPageDimension {
		return nil, fmt.Errorf("dimensão excede o limite de %dx%d (arquivo: %s)", uploadMaxPageDimension, uploadMaxPageDimension, originalName)
	}
	if cfg.Width*cfg.Height > uploadMaxPageTotalPixels {
		return nil, fmt.Errorf("total de pixels excede o limite de %d MP (arquivo: %s)", uploadMaxPageTotalPixels/1024/1024, originalName)
	}

	ct := contentTypeFor(originalName)
	format := imageFormatFromExt(ext)
	thumb := makeThumb(data, ct)

	hash := sha256.Sum256(data)
	p := &uploadPageInfo{
		Name:        originalName,
		ContentType: ct,
		Width:       cfg.Width,
		Height:      cfg.Height,
		Data:        data,
		Hash:        hex.EncodeToString(hash[:]),
		Size:        int64(len(data)),
		Format:      format,
	}
	if thumb != nil {
		th := sha256.Sum256(thumb)
		p.ThumbData = thumb
		p.ThumbHash = hex.EncodeToString(th[:])
		p.ThumbSize = int64(len(thumb))
		p.ThumbWidth, p.ThumbHeight = thumbDims(thumb)
	}
	return p, nil
}

func detectChapterNumber(name string) (int, bool, bool) {
	matches := uploadChapterNumberRe.FindAllStringSubmatchIndex(name, -1)
	if len(matches) == 0 {
		base := strings.TrimSuffix(name, filepath.Ext(name))
		base = strings.TrimLeft(base, " ._-")
		// Try to extract first number group from the beginning, skipping negative numbers
		for i := 0; i < len(base); i++ {
			if isDigit(base[i]) {
				// Check if preceded by "-"
				if i > 0 && base[i-1] == '-' {
					continue
				}
				j := i
				for j < len(base) && isDigit(base[j]) {
					j++
				}
				if j > i {
					n, _ := strconv.Atoi(base[i:j])
					if n > 0 {
						return n, true, false
					}
				}
				break
			}
		}
		return 0, false, false
	}

	// Filter out matches where the number is preceded by "-"
	var validMatches [][]int
	for _, match := range matches {
		if match[2] >= 0 && match[3] >= 0 {
			if match[2] > 0 && name[match[2]-1] == '-' {
				continue // Skip negative numbers
			}
			validMatches = append(validMatches, match)
		}
	}

	if len(validMatches) == 0 {
		return 0, false, false
	}

	if len(validMatches) > 1 {
		n := parseChapterNumber(name, validMatches[0])
		return n, true, true
	}
	n := parseChapterNumber(name, validMatches[0])
	return n, true, false
}

func parseChapterNumber(name string, match []int) int {
	if match[2] >= 0 && match[3] >= 0 && match[3] <= len(name) {
		s := name[match[2]:match[3]]
		if idx := strings.Index(s, "."); idx >= 0 {
			s = s[:idx]
		}
		n, _ := strconv.Atoi(s)
		return n
	}
	return 0
}

func naturalLess(a, b string) bool {
	return naturalCompare(a, b) < 0
}

func naturalCompare(a, b string) int {
	for i, j := 0, 0; i < len(a) && j < len(b); {
		if isDigit(a[i]) && isDigit(b[j]) {
			na, ni := readNumber(a, i)
			nb, nj := readNumber(b, j)
			if na != nb {
				if na < nb {
					return -1
				}
				return 1
			}
			i, j = ni, nj
			continue
		}
		ca, cb := a[i], b[j]
		if ca < cb {
			return -1
		}
		if ca > cb {
			return 1
		}
		i++
		j++
	}
	if len(a) < len(b) {
		return -1
	}
	if len(a) > len(b) {
		return 1
	}
	return 0
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func readNumber(s string, i int) (int, int) {
	j := i
	for j < len(s) && isDigit(s[j]) {
		j++
	}
	n, _ := strconv.Atoi(s[i:j])
	return n, j
}

func isImageExt(base string) bool {
	ext := strings.ToLower(base)
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".bmp", ".tiff", ".tif":
		return true
	}
	return false
}

type namedData struct {
	name string
	data []byte
}

func pageStorageKey(seriesID string, number, page int, hash, originalName string) string {
	ext := filepath.Ext(originalName)
	return fmt.Sprintf("series/%s/chapters/%03d/%04d-%s%s", seriesID, number, page, hash, ext)
}

func thumbStorageKey(seriesID string, number, page int, hash string) string {
	return fmt.Sprintf("series/%s/chapters/%03d/thumbs/%04d-%s.jpg", seriesID, number, page, hash)
}
