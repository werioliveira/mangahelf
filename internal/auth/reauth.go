package auth

import (
	"context"

	"github.com/google/uuid"
)

type ReauthService struct {
	q    *Queries
	cfg  Config
	sess *SessionService
	totp *TOTPService
}

func NewReauthService(q *Queries, cfg Config, sess *SessionService, totp *TOTPService) *ReauthService {
	return &ReauthService{q: q, cfg: cfg, sess: sess, totp: totp}
}

func (s *ReauthService) VerifyPassword(ctx context.Context, userID uuid.UUID, password string) (bool, error) {
	rec, err := s.q.GetUserByID(ctx, userID)
	if err != nil {
		return false, err
	}
	if rec.PasswordHash == nil {
		return false, nil
	}
	return false, nil
}

func (s *ReauthService) VerifyTOTP(ctx context.Context, userID uuid.UUID, code string) (bool, error) {
	return s.totp.Verify(ctx, userID, code)
}

func (s *ReauthService) VerifyRecovery(ctx context.Context, userID uuid.UUID, code string) (bool, error) {
	h := hmacSHA256(s.cfg.CurrentEncryptionKey().Key, []byte(code))
	return s.q.ConsumeRecoveryCode(ctx, userID, h)
}

func (s *ReauthService) UpdateAuthTime(ctx context.Context, userID uuid.UUID) error {
	return nil
}

