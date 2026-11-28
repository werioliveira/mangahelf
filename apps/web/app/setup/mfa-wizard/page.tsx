"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { QrCode, Loader2, AlertCircle, CheckCircle, Shield, ArrowLeft, RefreshCw } from "lucide-react";
import RecoveryCodesDisplay from "@/components/recovery-codes-display";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

type WizardStep = "begin" | "verify" | "recovery";

export default function MFAWizardPage() {
  const [step, setStep] = useState<WizardStep>("begin");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showRecovery, setShowRecovery] = useState(false);
  const router = useRouter();

  useEffect(() => {
    fetch(`${API_URL}/auth/mfa/status`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        if (data.totp_confirmed) {
          router.push("/account/security");
        } else if (data.totp_enrolled) {
          setStep("verify");
        }
      })
      .catch(() => {});
  }, [router]);

  const handleBegin = async () => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/mfa/totp/begin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      });
      if (!res.ok) throw new Error("Falha ao iniciar configuração MFA");
      const data = await res.json();
      setOtpauthUrl(data.otpauth_url);
      setStep("verify");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/mfa/totp/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ code }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Código inválido");
      }
      const data = await res.json();
      setRecoveryCodes(data.recovery_codes);
      setShowRecovery(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCloseRecovery = () => {
    setShowRecovery(false);
    router.push("/account/security");
    router.refresh();
  };

  const handleRetry = () => {
    setCode("");
    setError("");
    setStep("begin");
  };

  const renderQRCode = (url: string) => {
    // Using a simple QR code generator via Google Charts API
    // In production, you might want to use a local QR library
    return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`;
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="mb-8">
          <button onClick={() => router.back()} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6">
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <div className="text-center">
            <div className="flex items-center justify-center gap-2 mb-4">
              <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 text-primary">
                <Shield className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-bold text-foreground tracking-tight">Configurar MFA</h1>
            </div>
            <p className="text-muted-foreground">
              Adicione uma camada extra de segurança à sua conta com autenticação de dois fatores (TOTP).
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-destructive/10 border border-destructive rounded-lg text-sm text-destructive flex items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {step === "begin" && (
          <div className="bg-card rounded-2xl border border-border shadow-sm p-8 text-center">
            <p className="text-muted-foreground mb-8 max-w-md mx-auto">
              Ao ativar o MFA, você precisará do seu app autenticador (Google Authenticator, Authy, 1Password, etc.) para fazer login.
            </p>
            <button
              onClick={handleBegin}
              disabled={loading}
              className="w-full py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Configurando...
                </span>
              ) : (
                "Iniciar configuração"
              )}
            </button>
          </div>
        )}

        {step === "verify" && (
          <div className="bg-card rounded-2xl border border-border shadow-sm p-8">
            <div className="mb-6">
              <h2 className="text-xl font-semibold text-foreground mb-2">Passo 1: Escaneie o QR Code</h2>
              <p className="text-sm text-muted-foreground mb-4">
                Abra seu app autenticador e escaneie o código QR abaixo. Ou digite a chave manualmente:
              </p>
              <div className="bg-muted p-3 rounded-lg font-mono text-xs text-muted-foreground break-all mb-4">
                {otpauthUrl.replace("otpauth://totp/", "").split("?")[0]}
              </div>
              <div className="flex justify-center mb-6">
                <div className="bg-white p-4 rounded-lg border border-border">
                  <img
                    src={renderQRCode(otpauthUrl)}
                    alt="QR Code para configuração do TOTP"
                    className="w-48 h-48"
                  />
                </div>
              </div>
            </div>

            <div className="mb-6">
              <h2 className="text-xl font-semibold text-foreground mb-2">Passo 2: Digite o código</h2>
              <p className="text-sm text-muted-foreground mb-4">
                Digite o código de 6 dígitos gerado pelo seu app autenticador.
              </p>
              <form onSubmit={handleVerify} className="max-w-xs">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    maxLength={6}
                    className="flex-1 rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none text-center tracking-widest font-mono text-lg"
                    required
                    autoComplete="one-time-code"
                    disabled={loading}
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={loading || code.length !== 6}
                    className="px-6 py-3 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Verificar"
                    )}
                  </button>
                </div>
              </form>
            </div>

            <button
              onClick={handleRetry}
              disabled={loading}
              className="w-full text-sm text-primary hover:text-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/20 rounded disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4 inline mr-1" />
              Gerar novo QR Code
            </button>
          </div>
        )}

        {showRecovery && (
          <RecoveryCodesDisplay
            codes={recoveryCodes}
            onClose={handleCloseRecovery}
          />
        )}
      </div>
    </div>
  );
}