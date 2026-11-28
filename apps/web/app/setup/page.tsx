"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, Lock, ArrowRight, ShieldAlert } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

export default function SetupPage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetch(`${API_URL}/setup/status`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        if (!data.needs_setup) {
          router.replace("/auth/login");
        }
      })
      .catch(() => router.replace("/auth/login"))
      .finally(() => setChecking(false));
  }, [router]);

  if (checking) {
    return (
      <section className="relative min-h-screen flex items-center justify-center bg-background px-4">
        <div className="text-muted-foreground">Verificando...</div>
      </section>
    );
  }

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ token, email, username, password }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || `Erro ao configurar (${res.status})`);
      }

      router.push("/auth/login");
      router.refresh();
    } catch (err: any) {
      setError(err.message || "Erro ao configurar o primeiro owner");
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
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Primeiro acesso</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Crie o primeiro dono (owner) da instância. Este passo é necessário apenas uma vez.
          </p>
        </div>

        <div className="bg-card rounded-2xl border border-border shadow-sm p-8">
          <form onSubmit={handleSetup} className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Token de setup
              </label>
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Cole o token impresso no log do backend"
                className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none"
                required
                autoComplete="off"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none"
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Usuário
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none"
                required
                autoComplete="username"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-foreground mb-1">
                Senha
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-border px-4 py-3 text-foreground bg-background focus:ring-2 focus:ring-primary focus:border-primary outline-none"
                required
                autoComplete="new-password"
                minLength={12}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Mínimo 12 caracteres.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-70 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <svg className="w-4 h-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938V7.938A7.962 7.962 0 014 12z"></path>
                  </svg>
                  Configurando...
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4" />
                  Criar primeiro dono
                </span>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          Já tem um dono?{" "}
          <Link
            href="/auth/login"
            className="font-medium text-primary hover:text-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/20 rounded"
          >
            Faça login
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
