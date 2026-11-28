"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Key, ArrowRight, UserPlus, Mail } from "lucide-react";
import { btnPrimary, btnOutline } from "@/lib/ui";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

function toBase64url(buf: ArrayBuffer | null): string | null {
  if (!buf) return null;
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(str: string): Uint8Array {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) base64 += "=";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export default function PasskeyPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [csrfToken, setCsrfToken] = useState("");

  const getNext = (): string => {
    if (typeof window === "undefined") return "/";
    return new URLSearchParams(window.location.search).get("next") || "/";
  };

  useEffect(() => {
    fetch(`${API_URL}/auth/me`, { credentials: "include" })
      .then((res) => {
        setAuthenticated(res.ok);
        const token = res.headers.get("x-csrf-token");
        if (token) setCsrfToken(token);
      })
      .catch(() => setAuthenticated(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    if (e) e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const begin = await fetch(`${API_URL}/auth/passkey/login/begin`, {
        method: "POST",
        credentials: "include",
      });
      if (!begin.ok) throw new Error("Não foi possível iniciar o login com access key");
      const options: any = await begin.json();

      const publicKey: PublicKeyCredentialRequestOptions = {
        ...options,
        challenge: fromBase64url(options.challenge),
        allowCredentials: (options.allowCredentials ?? []).map((c: any) => ({
          ...c,
          id: fromBase64url(c.id),
        })),
      };

      const credential = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential;
      const resp = credential.response as AuthenticatorAssertionResponse;

      const payload = {
        id: toBase64url(credential.rawId),
        rawId: toBase64url(credential.rawId),
        type: credential.type,
        response: {
          authenticatorData: toBase64url(resp.authenticatorData),
          clientDataJSON: toBase64url(resp.clientDataJSON),
          signature: toBase64url(resp.signature),
          userHandle: resp.userHandle ? toBase64url(resp.userHandle) : undefined,
        },
      };

      const finish = await fetch(`${API_URL}/auth/passkey/login/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!finish.ok) throw new Error("Falha ao validar a access key");
      router.push(getNext());
      router.refresh();
    } catch (err: any) {
      setError(err.message || "Erro ao fazer login com access key");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    if (e) e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const begin = await fetch(`${API_URL}/auth/passkey/register/begin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        credentials: "include",
      });
      if (!begin.ok) throw new Error("Não foi possível iniciar o cadastro da access key");
      const options: any = await begin.json();

      const publicKey: PublicKeyCredentialCreationOptions = {
        ...options,
        challenge: fromBase64url(options.challenge),
        user: {
          ...options.user,
          id: fromBase64url(options.user.id),
        },
      };

      const credential = (await navigator.credentials.create({
        publicKey,
      })) as PublicKeyCredential;
      const resp = credential.response as AuthenticatorAttestationResponse;

      const payload = {
        id: toBase64url(credential.rawId),
        rawId: toBase64url(credential.rawId),
        type: credential.type,
        response: {
          clientDataJSON: toBase64url(resp.clientDataJSON),
          attestationObject: toBase64url(resp.attestationObject),
          transports: resp.getTransports ? resp.getTransports() : [],
        },
      };

      const finish = await fetch(`${API_URL}/auth/passkey/register/finish`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!finish.ok) throw new Error("Falha ao cadastrar a access key");
      setMode("login");
    } catch (err: any) {
      setError(err.message || "Erro ao cadastrar access key");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="relative min-h-screen flex items-center justify-center bg-background px-4">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary">
              <Key className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">MangaShelf</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Acesso por access key (passkey). Sem senha, somente seu dispositivo.
          </p>
        </div>

        <div className="bg-card rounded-2xl border border-border shadow-sm p-8">
          {mode === "login" ? (
            <div className="space-y-6">
              <button
                onClick={handleLogin}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg className="w-4 h-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938V7.938A7.962 7.962 0 014 12z"></path>
                    </svg>
                    Autenticando...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Key className="w-4 h-4" />
                    Entrar com access key
                  </span>
                )}
              </button>

              {authenticated === true && (
                <>
                  <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                      <span className="w-full border-t border-border"></span>
                    </div>
                    <div className="relative flex justify-center text-xs uppercase">
                      <span className="bg-card px-2 text-muted-foreground">Ou cadastrar uma nova access key</span>
                    </div>
                  </div>
                  <button
                    onClick={() => setMode("register")}
                    className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    Cadastrar nova access key
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <p className="text-sm text-muted-foreground">
                Toque no seu dispositivo para criar uma nova access key nesta conta.
              </p>
              <button
                onClick={handleRegister}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <svg className="w-4 h-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938V7.938A7.962 7.962 0 014 12z"></path>
                    </svg>
                    Cadastrando...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    Criar access key
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        <p className="text-center text-sm text-muted-foreground">
          Prefere usar senha?{" "}
          <Link
            href={`/auth/login?next=${encodeURIComponent(getNext())}`}
            className="font-medium text-primary hover:text-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/20 rounded"
          >
            Faça login com senha
          </Link>
        </p>

        {error && (
          <div className="bg-destructive/10 border border-destructive rounded-lg p-4 text-sm text-destructive">
            {error}
          </div>
        )}
      </div>
    </section>
  );
}
