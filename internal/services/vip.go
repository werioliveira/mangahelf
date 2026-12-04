package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"time"
)

type VipPlan struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Duration  int    `json:"duration"` // dias, ex: 30, 90, 365
	Perks     string `json:"perks"`    // JSON
	CreatedAt string `json:"created_at"`
}

type CreatePlanInput struct {
	Name     string `json:"name"`
	Duration int    `json:"duration"` // dias, ex: 30, 90, 365
	Perks    string `json:"perks"`
}

type GrantVipInput struct {
	UserID string `json:"user_id"`
	PlanID string `json:"plan_id"`
	Source string `json:"source"` // admin | voucher | payment
}

type RedeemVoucherInput struct {
	Code   string `json:"code"`
	UserID string `json:"user_id"`
}

type VipStatus struct {
	HasActiveVip  bool   `json:"has_active_vip"`
	PlanName      string `json:"plan_name,omitempty"`
	ExpiresAt     string `json:"expires_at,omitempty"`
	DaysRemaining int    `json:"days_remaining,omitempty"`
	Source        string `json:"source,omitempty"`
}

type VipService struct {
	db               *sql.DB
	trialDays        int
	earlyAccessHours int
	maxDevices       int
}

func NewVipService(db *sql.DB, trialDays, earlyAccessHours, maxDevices int) *VipService {
	return &VipService{
		db:               db,
		trialDays:        trialDays,
		earlyAccessHours: earlyAccessHours,
		maxDevices:       maxDevices,
	}
}

func (s *VipService) CreatePlan(ctx context.Context, in CreatePlanInput) (VipPlan, error) {
	if in.Name == "" {
		return VipPlan{}, errors.New("nome e obrigatorio")
	}
	if in.Duration <= 0 {
		return VipPlan{}, errors.New("duracao deve ser maior que zero")
	}
	var id string
	err := s.db.QueryRowContext(ctx,
		"INSERT INTO vip_plans (name, duration, duration_days, perks) VALUES ($1, $2::interval, $3, $4) RETURNING id, name, duration_days, perks, created_at",
		in.Name, fmt.Sprintf("%d days", in.Duration), in.Duration, in.Perks,
	).Scan(&id, &in.Name, &in.Duration, &in.Perks, new(string))
	if err != nil {
		return VipPlan{}, err
	}
	return VipPlan{ID: id, Name: in.Name, Duration: in.Duration, Perks: in.Perks}, nil
}

func (s *VipService) ListPlans(ctx context.Context) ([]VipPlan, error) {
	rows, err := s.db.QueryContext(ctx, "SELECT id, name, duration_days, perks, created_at FROM vip_plans ORDER BY created_at DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []VipPlan
	for rows.Next() {
		var p VipPlan
		if err := rows.Scan(&p.ID, &p.Name, &p.Duration, &p.Perks, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *VipService) GrantVip(ctx context.Context, in GrantVipInput) error {
	if in.UserID == "" {
		return errors.New("user_id e obrigatorio")
	}
	if in.PlanID == "" {
		return errors.New("plan_id e obrigatorio")
	}
	if in.Source == "" {
		in.Source = "admin"
	}
	// verificar se o plano existe e buscar duracao em dias
	var days int
	err := s.db.QueryRowContext(ctx, "SELECT duration_days FROM vip_plans WHERE id=$1", in.PlanID).Scan(&days)
	if err != nil {
		if err == sql.ErrNoRows {
			return errors.New("plano nao encontrado")
		}
		return err
	}
	// verificar se o usuario existe
	var exists bool
	err = s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", in.UserID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}
	// inserir assinatura VIP
	_, err = s.db.ExecContext(ctx,
		"INSERT INTO vip_memberships (user_id, plan_id, starts_at, expires_at, source) VALUES ($1, $2, now(), now() + $3 * interval '1 day', $4)",
		in.UserID, in.PlanID, days, in.Source,
	)
	return err
}

func (s *VipService) RedeemVoucher(ctx context.Context, in RedeemVoucherInput) error {
	if in.Code == "" {
		return errors.New("codigo e obrigatorio")
	}
	if in.UserID == "" {
		return errors.New("user_id e obrigatorio")
	}
	codeHash := hashVoucherCode(in.Code)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// buscar voucher valido e nao expirado (bloqueia a linha ate o commit)
	var planID string
	var maxUses, usedCount int
	var expiresAt sql.NullTime
	err = tx.QueryRowContext(ctx,
		"SELECT plan_id, max_uses, used_count, expires_at FROM vip_vouchers WHERE code_hash=$1 FOR UPDATE",
		codeHash,
	).Scan(&planID, &maxUses, &usedCount, &expiresAt)
	if err != nil {
		if err == sql.ErrNoRows {
			return errors.New("voucher nao encontrado")
		}
		return err
	}
	if usedCount >= maxUses {
		return errors.New("voucher esgotado")
	}
	if expiresAt.Valid && expiresAt.Time.Before(time.Now()) {
		return errors.New("voucher expirado")
	}
	// verificar se o usuario existe
	var exists bool
	err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", in.UserID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}
	// buscar duracao do plano
	var days int
	err = tx.QueryRowContext(ctx, "SELECT duration_days FROM vip_plans WHERE id=$1", planID).Scan(&days)
	if err != nil {
		return err
	}
	// conceder VIP
	_, err = tx.ExecContext(ctx,
		"INSERT INTO vip_memberships (user_id, plan_id, starts_at, expires_at, source) VALUES ($1, $2, now(), now() + $3 * interval '1 day', 'voucher')",
		in.UserID, planID, days,
	)
	if err != nil {
		return err
	}
	// incrementar contador de usos
	_, err = tx.ExecContext(ctx, "UPDATE vip_vouchers SET used_count = used_count + 1 WHERE code_hash=$1", codeHash)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (s *VipService) GetVipStatus(ctx context.Context, userID string) (VipStatus, error) {
	var status VipStatus
	var planName sql.NullString
	var expiresAt sql.NullTime
	var source sql.NullString
	err := s.db.QueryRowContext(ctx,
		`SELECT vp.name, vm.expires_at, vm.source
		 FROM vip_memberships vm
		 JOIN vip_plans vp ON vp.id = vm.plan_id
		 WHERE vm.user_id=$1 AND vm.expires_at > now()
		 ORDER BY vm.expires_at ASC
		 LIMIT 1`,
		userID,
	).Scan(&planName, &expiresAt, &source)
	if err != nil {
		if err == sql.ErrNoRows {
			status.HasActiveVip = false
			return status, nil
		}
		return status, err
	}
	status.HasActiveVip = true
	if planName.Valid {
		status.PlanName = planName.String
	}
	if expiresAt.Valid {
		status.ExpiresAt = expiresAt.Time.Format(time.RFC3339)
		status.DaysRemaining = int(time.Until(expiresAt.Time).Hours() / 24)
		if status.DaysRemaining < 0 {
			status.DaysRemaining = 0
		}
	}
	if source.Valid {
		status.Source = source.String
	}
	return status, nil
}

func generateVoucherCode() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func hashVoucherCode(code string) string {
	sum := sha256.Sum256([]byte(code))
	return hex.EncodeToString(sum[:])
}

func (s *VipService) CreateVoucher(ctx context.Context, planID string, maxUses int, expiresAt *time.Time) (string, error) {
	code, err := generateVoucherCode()
	if err != nil {
		return "", err
	}
	codeHash := hashVoucherCode(code)
	// verificar se o plano existe
	var days int
	err = s.db.QueryRowContext(ctx, "SELECT duration_days FROM vip_plans WHERE id=$1", planID).Scan(&days)
	if err != nil {
		return "", err
	}
	_ = days // duracao nao eh necessaria na criacao do voucher, so no resgate
	var expArg any
	if expiresAt != nil {
		expArg = *expiresAt
	}
	_, err = s.db.ExecContext(ctx,
		"INSERT INTO vip_vouchers (code_hash, plan_id, max_uses, expires_at) VALUES ($1, $2, $3, $4)",
		codeHash, planID, maxUses, expArg,
	)
	if err != nil {
		return "", err
	}
	return code, nil
}

// ListVouchers lista todos os vouchers com informações do plano associado.
func (s *VipService) ListVouchers(ctx context.Context) ([]VipVoucher, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT vv.code_hash, vv.plan_id, vp.name, vv.max_uses, vv.used_count, vv.expires_at, vv.created_at
		 FROM vip_vouchers vv
		 JOIN vip_plans vp ON vp.id = vv.plan_id
		 ORDER BY vv.created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []VipVoucher
	for rows.Next() {
		var v VipVoucher
		var codeHash string
		var expiresAt sql.NullTime
		if err := rows.Scan(&codeHash, &v.PlanID, &v.PlanName, &v.MaxUses, &v.UsedCount, &expiresAt, &v.CreatedAt); err != nil {
			return nil, err
		}
		v.ID = codeHash
		v.CodePrefix = codeHash[:8]
		if expiresAt.Valid {
			formatted := expiresAt.Time.Format(time.RFC3339)
			v.ExpiresAt = &formatted
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// VipCoupon representa um cupom VIP com metadados de desconto.
type VipCoupon struct {
	ID              string  `json:"id"`
	Code            string  `json:"code"`
	PlanID          string  `json:"plan_id"`
	PlanName        string  `json:"plan_name"`
	DiscountPercent int     `json:"discount_percent"`
	MaxUses         int     `json:"max_uses"`
	UsedCount       int     `json:"used_count"`
	ExpiresAt       *string `json:"expires_at,omitempty"`
	CreatedAt       string  `json:"created_at"`
}

type RedeemCouponInput struct {
	Code   string `json:"code"`
	UserID string `json:"user_id"`
}

// CreateCoupon cria um cupom VIP vinculado a um plano.
func (s *VipService) CreateCoupon(ctx context.Context, planID string, discountPercent, maxUses int, expiresAt *time.Time) (string, error) {
	if planID == "" {
		return "", errors.New("plan_id e obrigatorio")
	}
	if discountPercent < 0 || discountPercent > 100 {
		return "", errors.New("desconto deve estar entre 0 e 100")
	}
	if maxUses <= 0 {
		maxUses = 1
	}
	// verificar se o plano existe
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM vip_plans WHERE id=$1)", planID).Scan(&exists)
	if err != nil {
		return "", err
	}
	if !exists {
		return "", errors.New("plano nao encontrado")
	}
	code, err := generateVoucherCode()
	if err != nil {
		return "", err
	}
	var expArg any
	if expiresAt != nil {
		expArg = *expiresAt
	}
	_, err = s.db.ExecContext(ctx,
		"INSERT INTO vip_coupons (code, plan_id, discount_percent, max_uses, expires_at) VALUES ($1, $2, $3, $4, $5)",
		code, planID, discountPercent, maxUses, expArg,
	)
	if err != nil {
		return "", err
	}
	return code, nil
}

// ListCoupons lista todos os cupons com informações do plano associado.
func (s *VipService) ListCoupons(ctx context.Context) ([]VipCoupon, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT vc.code, vc.plan_id, vp.name, vc.discount_percent, vc.max_uses, vc.used_count, vc.expires_at, vc.created_at
		 FROM vip_coupons vc
		 JOIN vip_plans vp ON vp.id = vc.plan_id
		 ORDER BY vc.created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []VipCoupon
	for rows.Next() {
		var c VipCoupon
		var expiresAt sql.NullTime
		if err := rows.Scan(&c.Code, &c.PlanID, &c.PlanName, &c.DiscountPercent, &c.MaxUses, &c.UsedCount, &expiresAt, &c.CreatedAt); err != nil {
			return nil, err
		}
		c.ID = c.Code
		if expiresAt.Valid {
			formatted := expiresAt.Time.Format(time.RFC3339)
			c.ExpiresAt = &formatted
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// RedeemCoupon resgata um cupom concedendo VIP ao usuario (como voucher), respeitando limites de uso.
func (s *VipService) RedeemCoupon(ctx context.Context, in RedeemCouponInput) error {
	if in.Code == "" {
		return errors.New("codigo e obrigatorio")
	}
	if in.UserID == "" {
		return errors.New("user_id e obrigatorio")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// buscar cupom valido e nao expirado (bloqueia a linha ate o commit)
	var planID string
	var maxUses, usedCount int
	var expiresAt sql.NullTime
	err = tx.QueryRowContext(ctx,
		"SELECT plan_id, max_uses, used_count, expires_at FROM vip_coupons WHERE code=$1 FOR UPDATE",
		in.Code,
	).Scan(&planID, &maxUses, &usedCount, &expiresAt)
	if err != nil {
		if err == sql.ErrNoRows {
			return errors.New("cupom nao encontrado")
		}
		return err
	}
	if usedCount >= maxUses {
		return errors.New("cupom esgotado")
	}
	if expiresAt.Valid && expiresAt.Time.Before(time.Now()) {
		return errors.New("cupom expirado")
	}
	// verificar se o usuario existe
	var exists bool
	err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)", in.UserID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("usuario nao encontrado")
	}
	// buscar duracao do plano
	var days int
	err = tx.QueryRowContext(ctx, "SELECT duration_days FROM vip_plans WHERE id=$1", planID).Scan(&days)
	if err != nil {
		return err
	}
	// conceder VIP (fonte voucher, pois o cupom reaproveita o fluxo de resgate)
	_, err = tx.ExecContext(ctx,
		"INSERT INTO vip_memberships (user_id, plan_id, starts_at, expires_at, source) VALUES ($1, $2, now(), now() + $3 * interval '1 day', 'voucher')",
		in.UserID, planID, days,
	)
	if err != nil {
		return err
	}
	// incrementar contador de usos
	_, err = tx.ExecContext(ctx, "UPDATE vip_coupons SET used_count = used_count + 1 WHERE code=$1", in.Code)
	if err != nil {
		return err
	}
	return tx.Commit()
}

// VipPlanUpdate representa mudancas permitidas em um plano VIP.
type VipVoucher struct {
	ID         string  `json:"id"`
	CodePrefix string  `json:"code_prefix"`
	PlanID     string  `json:"plan_id"`
	PlanName   string  `json:"plan_name"`
	MaxUses    int     `json:"max_uses"`
	UsedCount  int     `json:"used_count"`
	ExpiresAt  *string `json:"expires_at,omitempty"`
	CreatedAt  string  `json:"created_at"`
}

type VipPlanUpdate struct {
	Name     *string `json:"name,omitempty"`
	Duration *int    `json:"duration,omitempty"`
	Perks    *string `json:"perks,omitempty"`
}

// UpdatePlan permite editar um plano VIP existente.
func (s *VipService) UpdatePlan(ctx context.Context, planID string, in VipPlanUpdate) error {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM vip_plans WHERE id=$1)", planID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("plano nao encontrado")
	}

	sets := []string{}
	args := []any{}
	argIdx := 1
	if in.Name != nil {
		sets = append(sets, "name=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Name)
		argIdx++
	}
	if in.Duration != nil {
		sets = append(sets, "duration_days=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Duration)
		argIdx++
	}
	if in.Perks != nil {
		sets = append(sets, "perks=$"+strconv.Itoa(argIdx))
		args = append(args, *in.Perks)
		argIdx++
	}
	if len(sets) == 0 {
		return errors.New("nenhum campo para atualizar")
	}
	args = append(args, planID)

	query := "UPDATE vip_plans SET " + sets[0]
	for i := 1; i < len(sets); i++ {
		query += ", " + sets[i]
	}
	query += " WHERE id=$" + strconv.Itoa(argIdx)

	_, err = s.db.ExecContext(ctx, query, args...)
	return err
}

// DeletePlan remove um plano VIP existente.
func (s *VipService) DeletePlan(ctx context.Context, planID string) error {
	var exists bool
	err := s.db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM vip_plans WHERE id=$1)", planID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return errors.New("plano nao encontrado")
	}
	_, err = s.db.ExecContext(ctx, "DELETE FROM vip_plans WHERE id=$1", planID)
	return err
}

type VipMembership struct {
	ID        string `json:"id"`
	UserID    string `json:"user_id"`
	UserName  string `json:"user_name"`
	UserEmail string `json:"user_email"`
	PlanID    string `json:"plan_id"`
	PlanName  string `json:"plan_name"`
	StartsAt  string `json:"starts_at"`
	ExpiresAt string `json:"expires_at"`
	Source    string `json:"source"`
	CreatedAt string `json:"created_at"`
}

func (s *VipService) ListMemberships(ctx context.Context) ([]VipMembership, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT vm.id, vm.user_id, u.name, u.email, vm.plan_id, vp.name, vm.starts_at, vm.expires_at, vm.source, vm.created_at
		 FROM vip_memberships vm
		 JOIN users u ON u.id = vm.user_id
		 JOIN vip_plans vp ON vp.id = vm.plan_id
		 ORDER BY vm.created_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []VipMembership
	for rows.Next() {
		var m VipMembership
		if err := rows.Scan(&m.ID, &m.UserID, &m.UserName, &m.UserEmail, &m.PlanID, &m.PlanName, &m.StartsAt, &m.ExpiresAt, &m.Source, &m.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *VipService) RevokeMembership(ctx context.Context, membershipID string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM vip_memberships WHERE id=$1", membershipID)
	return err
}

func (s *VipService) ExtendMembership(ctx context.Context, membershipID string, extraDays int) error {
	if extraDays <= 0 {
		return errors.New("dias adicionais deve ser maior que zero")
	}
	_, err := s.db.ExecContext(ctx,
		"UPDATE vip_memberships SET expires_at = expires_at + $1 * interval '1 day' WHERE id=$2",
		extraDays, membershipID)
	return err
}
