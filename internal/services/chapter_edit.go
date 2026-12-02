package services

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"

	"github.com/mangashelf/mangashelf/internal/uploadstate"
)

// ResolveConflict aplica uma aÃ§Ã£o explÃ­cita de resoluÃ§Ã£o de conflito editorial.
//   - renumber: move para o prÃ³ximo nÃºmero livre e limpa has_conflict.
//   - confirm:  mantÃ©m o nÃºmero atual e limpa has_conflict/number_ambiguous.
//   - skip:     mantÃ©m em needs_review (nÃ£o publica) e limpa as flags.
func (s *ChapterService) ResolveConflict(ctx context.Context, id, action string, number *float64) (Chapter, error) {
	ch, err := s.Get(ctx, id)
	if err != nil {
		return Chapter{}, err
	}

	switch action {
	case "renumber":
		start := ch.Number + 1
		if number != nil && *number > 0 {
			start = *number
		}
		n, err := s.nextFreeChapterNumber(ctx, ch.SeriesID, int(start))
		if err != nil {
			return Chapter{}, err
		}
		ch.Number = float64(n)
		ch.HasConflict = false
		ch.NumberAmbiguous = false
	case "confirm":
		if number != nil && *number > 0 && *number != ch.Number {
			var existingID string
			err := s.db.QueryRowContext(ctx, `SELECT id FROM chapters WHERE series_id=$1 AND number=$2 AND id<>$3`, ch.SeriesID, *number, ch.ID).Scan(&existingID)
			if err == nil {
				return Chapter{}, ErrChapterNumberConflict
			} else if err != sql.ErrNoRows {
				return Chapter{}, fmt.Errorf("falha ao verificar nÃºmero duplicado: %w", err)
			}
			ch.Number = *number
		}
		ch.HasConflict = false
		ch.NumberAmbiguous = false
	case "skip":
		ch.HasConflict = false
		ch.NumberAmbiguous = false
		if ch.State == "" || ch.State == string(uploadstate.ChapterPublished) {
			ch.State = string(uploadstate.ChapterNeedsReview)
		}
	default:
		return Chapter{}, fmt.Errorf("aÃ§Ã£o de resoluÃ§Ã£o invÃ¡lida: %s", action)
	}

	_, err = s.db.ExecContext(ctx,
		`UPDATE chapters SET number=$1, state=$2, has_conflict=$3, number_ambiguous=$4, updated_at=now() WHERE id=$5`,
		ch.Number, ch.State, ch.HasConflict, ch.NumberAmbiguous, id,
	)
	if err != nil {
		return Chapter{}, err
	}
	return s.Get(ctx, id)
}

// AddPage grava uma nova pÃ¡gina (imagem) no capÃ­tulo e devolve o nÃºmero atribuÃ­do.
func (s *ChapterService) AddPage(ctx context.Context, chapterID, originalName string, data []byte) (int, error) {
	ch, err := s.Get(ctx, chapterID)
	if err != nil {
		return 0, err
	}
	p, err := pageFromBytes(data, originalName)
	if err != nil {
		return 0, err
	}

	var maxPage int
	if err := s.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(page_number),0) FROM chapter_pages WHERE chapter_id=$1`, chapterID).Scan(&maxPage); err != nil {
		return 0, err
	}
	pageNumber := maxPage + 1

	key := pageStorageKey(ch.SeriesID, int(ch.Number), pageNumber, p.Hash, p.Name)
	if err := s.st.Put(ctx, key, bytes.NewReader(p.Data), p.Size); err != nil {
		return 0, fmt.Errorf("enviar pÃ¡gina: %w", err)
	}

	if _, err := s.db.ExecContext(ctx,
		`INSERT INTO chapter_pages (chapter_id, page_number, storage_key, content_hash, content_type, size_bytes, width, height)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		chapterID, pageNumber, key, p.Hash, p.ContentType, p.Size, p.Width, p.Height,
	); err != nil {
		return 0, err
	}
	s.invalidateCache(ctx, ch.SeriesID, chapterID)
	return pageNumber, nil
}

// ReplacePage substitui o conteÃºdo de uma pÃ¡gina mantendo o page_number.
func (s *ChapterService) ReplacePage(ctx context.Context, chapterID string, pageNumber int, originalName string, data []byte) error {
	ch, err := s.Get(ctx, chapterID)
	if err != nil {
		return err
	}
	p, err := pageFromBytes(data, originalName)
	if err != nil {
		return err
	}

	var oldKey string
	err = s.db.QueryRowContext(ctx, `SELECT storage_key FROM chapter_pages WHERE chapter_id=$1 AND page_number=$2`, chapterID, pageNumber).Scan(&oldKey)
	if err == sql.ErrNoRows {
		return fmt.Errorf("pÃ¡gina %d nÃ£o encontrada", pageNumber)
	}
	if err != nil {
		return err
	}

	key := pageStorageKey(ch.SeriesID, int(ch.Number), pageNumber, p.Hash, p.Name)
	if err := s.st.Put(ctx, key, bytes.NewReader(p.Data), p.Size); err != nil {
		return fmt.Errorf("enviar pÃ¡gina: %w", err)
	}

	if _, err := s.db.ExecContext(ctx,
		`UPDATE chapter_pages SET storage_key=$1, content_hash=$2, content_type=$3, size_bytes=$4, width=$5, height=$6 WHERE chapter_id=$7 AND page_number=$8`,
		key, p.Hash, p.ContentType, p.Size, p.Width, p.Height, chapterID, pageNumber,
	); err != nil {
		return err
	}
	if oldKey != "" && oldKey != key {
		_ = s.st.Delete(ctx, oldKey)
	}
	s.invalidateCache(ctx, ch.SeriesID, chapterID)
	return nil
}

// DeletePage remove uma pÃ¡gina e renumera as subsequentes.
func (s *ChapterService) DeletePage(ctx context.Context, chapterID string, pageNumber int) error {
	ch, err := s.Get(ctx, chapterID)
	if err != nil {
		return err
	}
	var key string
	err = s.db.QueryRowContext(ctx, `SELECT storage_key FROM chapter_pages WHERE chapter_id=$1 AND page_number=$2`, chapterID, pageNumber).Scan(&key)
	if err == sql.ErrNoRows {
		return fmt.Errorf("pÃ¡gina %d nÃ£o encontrada", pageNumber)
	}
	if err != nil {
		return err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, `DELETE FROM chapter_pages WHERE chapter_id=$1 AND page_number=$2`, chapterID, pageNumber); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE chapter_pages SET page_number = page_number - 1 WHERE chapter_id=$1 AND page_number > $2`,
		chapterID, pageNumber,
	); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}

	if key != "" {
		_ = s.st.Delete(ctx, key)
	}
	s.invalidateCache(ctx, ch.SeriesID, chapterID)
	return nil
}

// SetCover define a capa do capÃ­tulo a partir do storage_key de uma pÃ¡gina.
func (s *ChapterService) SetCover(ctx context.Context, chapterID string, pageNumber int) error {
	ch, err := s.Get(ctx, chapterID)
	if err != nil {
		return err
	}
	var key string
	err = s.db.QueryRowContext(ctx, `SELECT storage_key FROM chapter_pages WHERE chapter_id=$1 AND page_number=$2`, chapterID, pageNumber).Scan(&key)
	if err == sql.ErrNoRows {
		return fmt.Errorf("pÃ¡gina %d nÃ£o encontrada", pageNumber)
	}
	if err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE chapters SET storage_key=$1, updated_at=now() WHERE id=$2`, key, chapterID); err != nil {
		return err
	}
	s.invalidateCache(ctx, ch.SeriesID, chapterID)
	return nil
}
