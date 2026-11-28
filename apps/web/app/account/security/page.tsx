"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shield, Key, Loader2, AlertCircle, CheckCircle, Trash2, QrCode } from "lucide-react";
import { useMFAStatus, fetchAuth } from "@/lib/api";

export default function SecurityPage() {
  const { data: mfaStatus, isLoading, mutate } = useMFAStatus();
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const router = useRouter();

  const handleRemoveMFA = async () => {
    if (!confirm("Tem certeza que deseja desativar a autenticação de dois fatores? Isso tornará sua conta menos segura.")) {
      return;
    }
    setError("");
    setRemoving(true);
    try {
      const res = await fetchAuth("/auth/mfa/totp/remove", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Falha ao remover MFA");
      }
      setSuccess("MFA desativado com sucesso");
      await mutate();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRemoving(false);
    }
  };

  if (isLoading) {
    return (
      <section className="min-h-screen bg-background">
        <div className="max-w-2xl mx-auto px-4 py-12">
          <div className="flex items-center justify-center gap-2 mb-8">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary">
              <Shield className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Segurança</h1>
          </div>
          <div className="bg-card rounded-2xl border border-border shadow-sm p-8 text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
            <p className="mt-4 text-muted-foreground">Carregando...</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary">
            <Shield className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Segurança</h1>
        </div>

        {error && (
          <div className="mb-6 p-4 bg-destructive/10 border border-destructive rounded-lg text-sm text-destructive flex items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}

        {success && (
          <div className="mb-6 p-4 bg-green-500/10 border border-green-500 rounded-lg text-sm text-green-500 flex items-center gap-2" role="status">
            <CheckCircle className="w-4 h-4 flex-shrink-0" />
            {success}
          </div>
        )}

        <div className="bg-card rounded-2xl border border-border shadow-sm p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4">Autenticação de dois fatores (2FA)</h2>

          {mfaStatus?.totp_confirmed ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-green-500/10 border border-green-500/20 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-green-500/20 text-green-500">
                    <CheckCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-medium text-foreground">MFA ativado</p>
                    <p className="text-sm text-muted-foreground">
                      Sua conta está protegida com autenticação TOTP
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    {mfaStatus.recovery_codes} códigos de recuperação disponíveis
                  </span>
                </div>
              </div>

              <div className="flex gap-3">
                <Link
                  href="/setup/mfa-wizard"
                  className="flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-secondary transition-colors"
                >
                  <QrCode className="w-4 h-4" />
                  Reconfigurar MFA
                </Link>
                <button
                  onClick={handleRemoveMFA}
                  disabled={removing}
                  className="flex items-center gap-2 px-4 py-2 border border-destructive/30 rounded-lg text-sm font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 transition-colors disabled:opacity-70"
                >
                  <Trash2 className="w-4 h-4" />
                  Desativar MFA
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-amber-500/20 text-amber-500">
                    <Key className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-medium text-foreground">MFA não configurado</p>
                    <p className="text-sm text-muted-foreground">
                      Adicione uma camada extra de segurança à sua conta
                    </p>
                  </div>
                </div>
              </div>

              <Link
                href="/setup/mfa-wizard"
                className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition-colors"
              >
                <Shield className="w-4 h-4" />
                Configurar autenticação de dois fatores
              </Link>
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-border">
            <h3 className="text-sm font-medium text-foreground mb-3">Passkeys (Access Keys)</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {mfaStatus?.passkey_count ?? 0} access key{ mfaStatus?.passkey_count !== 1 ? "s" : "" } cadastrada{ mfaStatus?.passkey_count !== 1 ? "s" : "" }.
            </p>
            <Link
              href="/auth/passkey"
              className="inline-flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-secondary transition-colors"
            >
              <Key className="w-4 h-4" />
              Gerenciar access keys
            </Link>
          </div>
        </div>

        <div className="mt-6 bg-card rounded-2xl border border-border shadow-sm p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4">Sessões ativas</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Gerencie os dispositivos que têm acesso à sua conta.
          </p>
          <Link
            href="/account/sessions"
            className="inline-flex items-center gap-2 px-4 py-2 border border-border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-secondary transition-colors"
          >
            Ver sessões
          </Link>
        </div>
      </div>
    </section>
  );
}