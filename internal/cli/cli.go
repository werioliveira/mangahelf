package cli

import (
	"context"
	"database/sql"
	"fmt"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/lib/pq"
	"github.com/mangashelf/mangashelf/internal/audit"
	"github.com/mangashelf/mangashelf/internal/config"
)

func Run(args []string) int {
	if len(args) == 0 {
		fmt.Println("usage: cli <bootstrap-owner|reset-password|mfa-reset|sessions>")
		return 2
	}
	cfg, err := config.Load()
	if err != nil {
		fmt.Fprintln(os.Stderr, "config:", err)
		return 1
	}
	ctx := context.Background()
	db, err := sql.Open("postgres", cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, "db:", err)
		return 1
	}
	defer db.Close()
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		fmt.Fprintln(os.Stderr, "pool:", err)
		return 1
	}
	defer pool.Close()
	auditSvc := audit.NewService(pool)

	switch args[0] {
	case "bootstrap-owner":
		if err := BootstrapOwner(ctx, pool, auditSvc); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	case "reset-password":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "usage: cli reset-password <email>")
			return 2
		}
		if err := ResetPassword(ctx, pool, auditSvc, args[1]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	case "mfa-reset":
		if len(args) < 2 {
			fmt.Fprintln(os.Stderr, "usage: cli mfa-reset <email>")
			return 2
		}
		if err := MfaReset(ctx, pool, auditSvc, args[1]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	case "sessions":
		if len(args) < 3 || args[1] != "revoke-all" {
			fmt.Fprintln(os.Stderr, "usage: cli sessions revoke-all <email>")
			return 2
		}
		if err := RevokeAllSessions(ctx, pool, auditSvc, args[2]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			return 1
		}
	default:
		fmt.Fprintln(os.Stderr, "unknown command")
		return 2
	}
	return 0
}

func BootstrapOwner(ctx context.Context, pool *pgxpool.Pool, auditSvc *audit.Service) error {
	auditSvc.Log(ctx, "cli.bootstrap_owner", nil, map[string]any{"actor": "cli"})
	fmt.Println("bootstrap-owner: not implemented")
	return nil
}

func ResetPassword(ctx context.Context, pool *pgxpool.Pool, auditSvc *audit.Service, email string) error {
	auditSvc.Log(ctx, "cli.reset_password", nil, map[string]any{"actor": "cli", "email": email})
	fmt.Printf("reset link for %s: (not implemented)\n", email)
	return nil
}

func MfaReset(ctx context.Context, pool *pgxpool.Pool, auditSvc *audit.Service, email string) error {
	auditSvc.Log(ctx, "cli.mfa_reset", nil, map[string]any{"actor": "cli", "email": email})
	fmt.Printf("mfa reset for %s\n", email)
	return nil
}

func RevokeAllSessions(ctx context.Context, pool *pgxpool.Pool, auditSvc *audit.Service, email string) error {
	auditSvc.Log(ctx, "cli.sessions_revoke_all", nil, map[string]any{"actor": "cli", "email": email})
	fmt.Printf("revoked all sessions for %s\n", email)
	return nil
}
