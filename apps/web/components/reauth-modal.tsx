"use client";

import { useState, useEffect, useRef } from "react";
import { X, Lock, Key, Loader2, AlertCircle, CheckCircle } from "lucide-react";
import { useRouter } from "next/navigation";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

type ReauthMethod = "password" | "totp";

interface ReauthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ReauthModal({ isOpen, onClose, onSuccess }: ReauthModalProps) {
  const [method, setMethod] = useState<ReauthMethod>("password");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const router = useRouter();
  const modalRef = useRef<HTMLDivElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      previousActiveElement.current = document.activeElement as HTMLElement;
      document.body.style.overflow = "hidden";
      setTimeout(() => modalRef.current?.focus(), 0);
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          onClose();
        }
        if (e.key === "Tab") {
          const focusableElements = modalRef.current?.querySelectorAll(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
          );
          if (focusableElements && focusableElements.length > 0) {
            const first = focusableElements[0] as HTMLElement;
            const last = focusableElements[focusableElements.length - 1] as HTMLElement;
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first.focus();
            }
          }
        }
      };
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }
  }, [isOpen, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const body: Record<string, string> = {};
      if (method === "password") {
        body.password = password;
      } else {
        body.totp = totp;
      }

      const res = await fetch(`${API_URL}/auth/reauth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || data.error || "Falha na reautenticação");
      }

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
        onClose();
      }, 500);
    } catch (err: any) {
      setError(err.message || "Erro ao reautenticar");
    } finally {
      setLoading(false);
    }
  };

  const handleSwitchMethod = () => {
    setMethod((prev) => (prev === "password" ? "totp" : "password"));
    setError("");
    setPassword("");
    setTotp("");
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reauth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-md bg-card rounded-2xl border border-border shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 id="reauth-title" className="text-lg font-semibold text-foreground">
            Reautenticação necessária
          </h2>
          <button
            onClick={onClose}
            disabled={loading}
            className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4">
          <p className="text-sm text-muted-foreground mb-4">
            Para sua segurança, confirme sua identidade antes de continuar.
          </p>

          <div className="flex gap-2 mb-4" role="tablist">
            <button
              role="tab"
              aria-selected={method === "password"}
              onClick={() => setMethod("password")}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                method === "password"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary"
              }`}
            >
              <span className="flex items-center justify-center gap-2">
                <Lock className="w-4 h-4" />
                Senha
              </span>
            </button>
            <button
              role="tab"
              aria-selected={method === "totp"}
              onClick={() => setMethod("totp")}
              className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                method === "totp"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary"
              }`}
            >
              <span className="flex items-center justify-center gap-2">
                <Key className="w-4 h-4" />
                TOTP
              </span>
            </button>
          </div>

          {error && (
            <div
              className="mb-4 p-3 bg-destructive/10 border border-destructive rounded-lg text-sm text-destructive flex items-center gap-2"
              role="alert"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {success && (
            <div
              className="mb-4 p-3 bg-green-500/10 border border-green-500 rounded-lg text-sm text-green-500 flex items-center gap-2"
              role="status"
            >
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              Reautenticação realizada com sucesso
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {method === "password" && (
              <div>
                <label htmlFor="reauth-password" className="block text-sm font-medium text-foreground mb-1">
                  Senha
                </label>
                <input
                  id="reauth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none"
                  required
                  autoComplete="current-password"
                  disabled={loading}
                  autoFocus
                />
              </div>
            )}

            {method === "totp" && (
              <div>
                <label htmlFor="reauth-totp" className="block text-sm font-medium text-foreground mb-1">
                  Código do autenticador (TOTP)
                </label>
                <input
                  id="reauth-totp"
                  type="text"
                  value={totp}
                  onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  maxLength={6}
                  className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none text-center tracking-widest font-mono text-lg"
                  required
                  autoComplete="one-time-code"
                  disabled={loading}
                  autoFocus
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Digite o código de 6 dígitos do seu app autenticador
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verificando...
                </span>
              ) : (
                "Confirmar"
              )}
            </button>
          </form>

          <button
            type="button"
            onClick={handleSwitchMethod}
            disabled={loading}
            className="w-full mt-4 text-sm text-primary hover:text-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/20 rounded disabled:opacity-50"
          >
            {method === "password" ? "Usar código TOTP" : "Usar senha"}
          </button>
        </div>
      </div>
    </div>
  );
}