// Seed de desenvolvimento: gera N séries de teste (120 por padrão) com
// capa, capítulos, páginas, gêneros, autor e views para ranking, tudo de
// forma determinística e idempotente (UUIDs/slugs derivados do índice).
//
// Uso: go run ./scripts/seed_mangas [-count 120] [-pages 10]
//
//	[-chapter-pages 3] [-clean]
//
// -clean apaga apenas as séries semeadas (slug seed-*) e os objetos delas
// no storage. Recusa rodar com APP_ENV=production.
package main

import (
	"bytes"
	"context"
	"crypto/md5"
	"crypto/sha256"
	"encoding/hex"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/local"
	"github.com/mangashelf/mangashelf/internal/adapters/storage/s3"
	"github.com/mangashelf/mangashelf/internal/config"
	"github.com/mangashelf/mangashelf/internal/ports"
)

const seedPrefix = "seed-"

var (
	firsts  = []string{"Crônicas", "Lendas", "Memórias", "Segredos", "Saga", "Diário", "Reino", "Império", "Escola", "Guild", "Torre", "Abismo"}
	seconds = []string{"do Cavaleiro", "da Espada", "do Dragão", "da Lua", "das Sombras", "do Abismo", "da Fênix", "do Imperador", "das Estrelas", "do Vulto", "da Floresta", "do Trono"}
	types   = []string{"manga", "manhwa", "manhua"}
	langs   = map[string]string{"manga": "ja", "manhwa": "ko", "manhua": "zh"}
	demos   = []string{"shounen", "seinen", "shoujo", "josei"}
)

func detUUID(seed string) string {
	h := md5.Sum([]byte("mangashelf-seed-v1:" + seed))
	h[6] = (h[6] & 0x0f) | 0x40
	h[8] = (h[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", h[0:4], h[4:6], h[6:8], h[8:10], h[10:16])
}

var accentReplacer = strings.NewReplacer(
	"á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a",
	"é", "e", "ê", "e", "ë", "e",
	"í", "i", "î", "i",
	"ó", "o", "ô", "o", "õ", "o", "ö", "o",
	"ú", "u", "û", "u",
	"ç", "c", "ñ", "n",
)

func slugify(s string) string {
	s = accentReplacer.Replace(strings.ToLower(s))
	var b strings.Builder
	lastDash := false
	for _, r := range s {
		switch {
		case r >= 'a' && r <= 'z' || r >= '0' && r <= '9':
			b.WriteRune(r)
			lastDash = false
		case !lastDash && b.Len() > 0:
			b.WriteRune('-')
			lastDash = true
		}
	}
	return strings.Trim(b.String(), "-")
}

func patternImage(w, h, variant int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	base := color.RGBA{
		uint8(50 + variant*37%190),
		uint8(60 + variant*53%170),
		uint8(90 + variant*71%150),
		255,
	}
	band := max(1, h/12)
	for y := 0; y < h; y++ {
		c := base
		if (y/band)%2 == 1 {
			c.R = uint8(int(c.R)*3/4 + 20)
			c.G = uint8(int(c.G)*3/4 + 20)
			c.B = uint8(int(c.B)*3/4 + 20)
		}
		for x := 0; x < w; x++ {
			px := c
			if (x/100)%3 == 0 {
				px.R = uint8(min(255, int(px.R)+25))
			}
			img.SetRGBA(x, y, px)
		}
	}
	return img
}

func encodeJPEG(img image.Image) []byte {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 82}); err != nil {
		log.Fatal("encode jpeg:", err)
	}
	return buf.Bytes()
}

type pageVariant struct {
	data   []byte
	width  int
	height int
}

func buildVariants() (covers [][]byte, pages []pageVariant) {
	for v := 0; v < 12; v++ {
		covers = append(covers, encodeJPEG(patternImage(600, 800, v*3+1)))
	}
	heights := []int{1200, 1400, 1600, 1800, 2100, 2400}
	for v := 0; v < 6; v++ {
		for _, h := range heights {
			pages = append(pages, pageVariant{
				data:   encodeJPEG(patternImage(800, h, v*7+2)),
				width:  800,
				height: h,
			})
		}
	}
	return covers, pages
}

func openStorage(cfg *config.Config) ports.MultipartStorage {
	switch cfg.StorageDriver {
	case "s3":
		st, err := s3.New(s3.S3Config{
			Endpoint:       cfg.S3Endpoint,
			Region:         cfg.S3Region,
			Bucket:         cfg.S3Bucket,
			AccessKey:      cfg.S3AccessKey,
			SecretKey:      cfg.S3SecretKey,
			ForcePathStyle: cfg.S3ForcePathStyle,
		})
		if err != nil {
			log.Fatalf("storage s3: %v", err)
		}
		return st
	case "local":
		return local.New(cfg.DataDir)
	default:
		log.Fatalf("STORAGE_DRIVER desconhecido: %q", cfg.StorageDriver)
		return nil
	}
}

func cleanSeed(ctx context.Context, pool *pgxpool.Pool, storage ports.MultipartStorage) {
	rows, err := pool.Query(ctx, `
		SELECT s.cover_storage_key FROM series s WHERE s.slug LIKE $1 AND s.cover_storage_key IS NOT NULL
		UNION ALL
		SELECT cp.storage_key FROM chapter_pages cp
		JOIN chapters c ON c.id = cp.chapter_id
		JOIN series s ON s.id = c.series_id
		WHERE s.slug LIKE $1`, seedPrefix+"%")
	if err != nil {
		log.Fatalf("clean: listar objetos: %v", err)
	}
	var keys []string
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err == nil && k != "" {
			keys = append(keys, k)
		}
	}
	rows.Close()

	removed := 0
	for _, k := range keys {
		if err := storage.Delete(ctx, k); err == nil {
			removed++
		}
	}
	if _, err := pool.Exec(ctx, `DELETE FROM series WHERE slug LIKE $1`, seedPrefix+"%"); err != nil {
		log.Fatalf("clean: apagar séries: %v", err)
	}
	if _, err := pool.Exec(ctx, `DELETE FROM authors WHERE slug = 'autor-seed'`); err != nil {
		log.Fatalf("clean: apagar autor: %v", err)
	}
	fmt.Printf("clean: %d objetos removidos do storage e séries %s%% apagadas\n", removed, seedPrefix)
}

func main() {
	count := flag.Int("count", 120, "número de séries a gerar")
	pagesPerChapter := flag.Int("pages", 10, "páginas nos capítulos com conteúdo")
	chaptersWithPages := flag.Int("chapter-pages", 3, "quantos capítulos iniciais recebem páginas")
	clean := flag.Bool("clean", false, "apaga as séries semeadas (slug seed-*) e seus objetos")
	flag.Parse()

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("config: %v", err)
	}
	if cfg.Env == "production" {
		log.Fatal("seed recusado com APP_ENV=production")
	}
	if cfg.DatabaseURL == "" {
		log.Fatal("DATABASE_URL não definida (configure o .env)")
	}

	ctx := context.Background()
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer pool.Close()
	storage := openStorage(cfg)

	if *clean {
		cleanSeed(ctx, pool, storage)
		return
	}

	// Gêneros existentes (migration 0036) para compor series_genres.
	type genre struct{ id, slug string }
	var genres []genre
	grows, err := pool.Query(ctx, `SELECT id::text, slug FROM genres ORDER BY slug`)
	if err != nil {
		log.Fatalf("gêneros: %v", err)
	}
	for grows.Next() {
		var g genre
		if err := grows.Scan(&g.id, &g.slug); err == nil {
			genres = append(genres, g)
		}
	}
	grows.Close()
	if len(genres) == 0 {
		log.Println("aviso: tabela genres vazia; séries serão criadas sem gêneros")
	}

	// series.group_id é NOT NULL: usa o grupo padrão (cria se não existir).
	var groupID string
	err = pool.QueryRow(ctx, `SELECT id::text FROM groups WHERE slug = 'padrao' LIMIT 1`).Scan(&groupID)
	if err != nil {
		groupID = detUUID("group-padrao")
		if _, err := pool.Exec(ctx, `
			INSERT INTO groups (id, name, slug) VALUES ($1, 'Padrão', 'padrao')
			ON CONFLICT (slug) DO NOTHING`, groupID); err != nil {
			log.Fatalf("grupo padrão: %v", err)
		}
		if err := pool.QueryRow(ctx, `SELECT id::text FROM groups WHERE slug = 'padrao' LIMIT 1`).Scan(&groupID); err != nil {
			log.Fatalf("grupo padrão (select): %v", err)
		}
	}

	authorID := detUUID("author")
	if _, err := pool.Exec(ctx, `
		INSERT INTO authors (id, name, slug, bio) VALUES ($1, 'Autor Seed', 'autor-seed', '')
		ON CONFLICT (slug) DO NOTHING`, authorID); err != nil {
		log.Fatalf("autor: %v", err)
	}

	covers, pageVars := buildVariants()
	now := time.Now().UTC()
	totalChapters, totalPages := 0, 0

	for i := 1; i <= *count; i++ {
		n := i - 1
		title := firsts[n%len(firsts)] + " " + seconds[(n/len(firsts))%len(seconds)]
		if n >= len(firsts)*len(seconds) {
			title += fmt.Sprintf(" %d", n/(len(firsts)*len(seconds))+1)
		}
		slug := fmt.Sprintf("%s%03d-%s", seedPrefix, i, slugify(title))
		seriesID := detUUID(fmt.Sprintf("series-%d", i))
		typ := types[i%len(types)]
		status := "ongoing"
		switch {
		case i%7 == 0:
			status = "completed"
		case i%11 == 0:
			status = "hiatus"
		}
		access := "public"
		if i%10 == 0 {
			access = "vip_only"
		}
		publishedAt := now.AddDate(0, 0, -(30 + i%600))
		publicAt := publishedAt.AddDate(0, 0, 7)
		ratingAvg := 2.5 + float64((i*7)%25)/10
		ratingCount := (i * 37) % 800
		synopsis := fmt.Sprintf("%s — obra de teste %d gerada pelo seed de desenvolvimento para validar listagem, busca, ranking e leitura no app.", title, i)

		coverKey := fmt.Sprintf("series/%s/cover.jpg", seriesID)
		cover := covers[i%len(covers)]
		if err := storage.Put(ctx, coverKey, bytes.NewReader(cover), int64(len(cover))); err != nil {
			log.Fatalf("capa da série %d: %v", i, err)
		}

		if _, err := pool.Exec(ctx, `
			INSERT INTO series (id, title, slug, synopsis, type, status, demography, original_language,
				release_year, access, publication_status, published_at, public_at, cover_storage_key,
				rating_avg, rating_count, group_id)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'published',$11,$12,$13,$14,$15,$16)
			ON CONFLICT (slug) DO UPDATE SET
				title=EXCLUDED.title, synopsis=EXCLUDED.synopsis, type=EXCLUDED.type,
				status=EXCLUDED.status, demography=EXCLUDED.demography,
				original_language=EXCLUDED.original_language, release_year=EXCLUDED.release_year,
				access=EXCLUDED.access, publication_status='published',
				published_at=EXCLUDED.published_at, public_at=EXCLUDED.public_at,
				cover_storage_key=EXCLUDED.cover_storage_key, group_id=EXCLUDED.group_id,
				rating_avg=EXCLUDED.rating_avg, rating_count=EXCLUDED.rating_count`,
			seriesID, title, slug, synopsis, typ, status, demos[i%len(demos)], langs[typ],
			2015+i%11, access, publishedAt, publicAt, coverKey, ratingAvg, ratingCount, groupID); err != nil {
			log.Fatalf("série %d: %v", i, err)
		}

		if _, err := pool.Exec(ctx, `
			INSERT INTO series_authors (series_id, author_id, role) VALUES ($1,$2,'author')
			ON CONFLICT DO NOTHING`, seriesID, authorID); err != nil {
			log.Fatalf("autor da série %d: %v", i, err)
		}

		if len(genres) > 0 {
			seen := map[int]bool{}
			for _, off := range []int{0, 3, 7} {
				gi := (i + off) % len(genres)
				if seen[gi] {
					continue
				}
				seen[gi] = true
				if _, err := pool.Exec(ctx, `
					INSERT INTO series_genres (series_id, genre_id) VALUES ($1,$2)
					ON CONFLICT DO NOTHING`, seriesID, genres[gi].id); err != nil {
					log.Fatalf("gênero da série %d: %v", i, err)
				}
			}
		}

		chapterAccess := "public"
		if access == "vip_only" {
			chapterAccess = "vip_only"
		}
		chapters := 5 + (i*7)%25
		latest := now.Add(-time.Duration(i%48) * time.Hour)
		for num := 1; num <= chapters; num++ {
			chapterID := detUUID(fmt.Sprintf("series-%d-chapter-%d", i, num))
			pubAt := latest.AddDate(0, 0, -7*(chapters-num))
			if _, err := pool.Exec(ctx, `
				INSERT INTO chapters (id, series_id, number, title, state, access, public_at)
				VALUES ($1,$2,$3,$4,'published',$5,$6)
				ON CONFLICT (series_id, number) DO UPDATE SET
					title=EXCLUDED.title, state='published', access=EXCLUDED.access,
					public_at=EXCLUDED.public_at`,
				chapterID, seriesID, num, fmt.Sprintf("Capítulo %d", num), chapterAccess, pubAt); err != nil {
				log.Fatalf("capítulo %d/%d: %v", i, num, err)
			}
			totalChapters++

			if num > *chaptersWithPages {
				continue
			}
			for p := 1; p <= *pagesPerChapter; p++ {
				variant := pageVars[(i*3+num*5+p*7)%len(pageVars)]
				sum := sha256.Sum256(variant.data)
				hash := hex.EncodeToString(sum[:])
				key := fmt.Sprintf("series/%s/chapters/%03d/%04d-%s.jpg", seriesID, num, p, hash[:8])
				if err := storage.Put(ctx, key, bytes.NewReader(variant.data), int64(len(variant.data))); err != nil {
					log.Fatalf("página %d/%d/%d: %v", i, num, p, err)
				}
				// Unique de chapter_pages é DEFERRABLE e ON CONFLICT não o
				// aceita como árbitro: apaga a linha da página e reinsere.
				if _, err := pool.Exec(ctx, `
					DELETE FROM chapter_pages WHERE chapter_id=$1 AND page_number=$2`,
					chapterID, p); err != nil {
					log.Fatalf("chapter_pages (delete) %d/%d/%d: %v", i, num, p, err)
				}
				if _, err := pool.Exec(ctx, `
					INSERT INTO chapter_pages (chapter_id, page_number, storage_key, content_hash,
						content_type, size_bytes, width, height)
					VALUES ($1,$2,$3,$4,'image/jpeg',$5,$6,$7)`,
					chapterID, p, key, hash, len(variant.data), variant.width, variant.height); err != nil {
					log.Fatalf("chapter_pages %d/%d/%d: %v", i, num, p, err)
				}
				if _, err := pool.Exec(ctx, `
					INSERT INTO pages (chapter_id, number, storage_key, width, height)
					VALUES ($1,$2,$3,$4,$5)
					ON CONFLICT (chapter_id, number) DO UPDATE SET
						storage_key=EXCLUDED.storage_key, width=EXCLUDED.width, height=EXCLUDED.height`,
					chapterID, p, key, variant.width, variant.height); err != nil {
					log.Fatalf("pages %d/%d/%d: %v", i, num, p, err)
				}
				totalPages++
			}
		}

		// Views recentes para o ranking (regeneradas a cada run).
		views := (i * 53) % 400
		if i%10 == 1 {
			views = 1000 + (i*29)%800
		}
		if _, err := pool.Exec(ctx, `DELETE FROM series_views WHERE series_id = $1`, seriesID); err != nil {
			log.Fatalf("views (delete) série %d: %v", i, err)
		}
		if views > 0 {
			if _, err := pool.Exec(ctx, `
				INSERT INTO series_views (series_id, viewed_at)
				SELECT $1, now() - ((g % 14) * interval '1 day') - ((g % 23) * interval '1 hour')
				FROM generate_series(1, $2) AS g`, seriesID, views); err != nil {
				log.Fatalf("views série %d: %v", i, err)
			}
		}

		if i%20 == 0 {
			log.Printf("...%d/%d séries (%d capítulos, %d páginas)", i, *count, totalChapters, totalPages)
		}
	}

	fmt.Printf("seed concluído: %d séries, %d capítulos, %d páginas, %d gêneros conectados por série (aprox.)\n",
		*count, totalChapters, totalPages, 3)
	if cfg.SearchDriver == "meilisearch" {
		fmt.Println("aviso: SEARCH_DRIVER=meilisearch — rode o reindex para as séries aparecerem na busca")
	}
	fmt.Println("para remover: go run ./scripts/seed_mangas -clean")
	os.Exit(0)
}
