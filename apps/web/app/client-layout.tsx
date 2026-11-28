"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useThemeSettings } from "@/lib/api";
import ReauthModal from "@/components/reauth-modal";

const isAuthPath = (pathname: string) =>
  pathname.startsWith("/auth/login") ||
  pathname.startsWith("/auth/register") ||
  pathname.startsWith("/auth/forgot") ||
  pathname.startsWith("/auth/reset") ||
  pathname.startsWith("/setup");

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");
  const { data: theme } = useThemeSettings();
  const [showReauthModal, setShowReauthModal] = useState(false);
  const [reauthSuccess, setReauthSuccess] = useState(0);

  // Intercepta respostas 401/403 globalmente (exceto em páginas de auth, para evitar loop infinito)
  useEffect(() => {
    if (isAuthPath(pathname)) return;
    let csrfToken = "";
    const originalFetch = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>): Promise<Response> => {
      const [input, init] = args;
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
      const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      // Ensure CSRF token is available before mutating requests
      if (!csrfToken && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
        try {
          const r = await originalFetch("/admin/settings", { credentials: "include" });
          const t = r.headers.get("X-CSRF-Token");
          if (t) csrfToken = t;
        } catch {}
      }
      if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && csrfToken) {
        headers.set("X-CSRF-Token", csrfToken);
      }
      if (url.startsWith("/admin/") || url.includes("/admin/")) headers.set("X-MS-Admin", "1");
      const res = await originalFetch(input, { ...init, headers, credentials: "include" });
      const newToken = res.headers.get("X-CSRF-Token");
      if (newToken) csrfToken = newToken;
      if (res.status === 401 || res.status === 403) {
        const clone = res.clone();
        clone.json().then((data: any) => {
          const code = data?.code;
          if (res.status === 401) {
            if (code === "reauth_required") {
              window.dispatchEvent(new CustomEvent("ms:reauth_required"));
            } else {
              window.location.href = `/auth/login?next=${encodeURIComponent(pathname)}`;
            }
          }
          if (res.status === 403) {
            if (code === "mfa_required" || code === "mfa_enrollment_required") {
              window.dispatchEvent(new CustomEvent("ms:mfa_required", { detail: { code } }));
            } else if (code === "reauth_required") {
              window.dispatchEvent(new CustomEvent("ms:reauth_required"));
            }
          }
        });
      }
      return res;
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, [pathname]);

  // Handle reauth_required event
  useEffect(() => {
    const handleReauthRequired = () => {
      setShowReauthModal(true);
    };
    window.addEventListener("ms:reauth_required", handleReauthRequired);
    return () => window.removeEventListener("ms:reauth_required", handleReauthRequired);
  }, []);

  // Handle mfa_required event
  useEffect(() => {
    const handleMfaRequired = (e: CustomEvent) => {
      const { code } = e.detail;
      if (code === "mfa_enrollment_required") {
        window.location.href = `/setup/mfa-wizard?next=${encodeURIComponent(pathname)}`;
      } else {
        window.location.href = `/setup/mfa-wizard?next=${encodeURIComponent(pathname)}`;
      }
    };
    window.addEventListener("ms:mfa_required", handleMfaRequired as EventListener);
    return () => window.removeEventListener("ms:mfa_required", handleMfaRequired as EventListener);
  }, [pathname]);

  const handleReauthClose = () => {
    setShowReauthModal(false);
  };

  const handleReauthSuccess = () => {
    setReauthSuccess((prev) => prev + 1);
    // Retry the original request by triggering a revalidation
    window.dispatchEvent(new CustomEvent("ms:reauth_success"));
  };

  // Session heartbeat - keep session alive every 10 minutes
  // Injetar cores do CMS como CSS variables no <html>
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.style.setProperty("--theme-primary", theme.primary);
    root.style.setProperty("--theme-secondary", theme.secondary);
    root.style.setProperty("--theme-accent", theme.accent);
  }, [theme]);

  // Session heartbeat - keep session alive every 10 minutes
  useEffect(() => {
    if (isAuthPath(pathname)) return;
    const interval = setInterval(() => {
      fetch("/api/auth/me", { credentials: "include" }).catch(() => {});
    }, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [pathname]);

  return (
    <>
      {!isAdmin && <Header />}
      <main className={`min-h-screen ${isAdmin ? "bg-slate-50 text-slate-900" : "bg-background"}`}>
        {children}
      </main>
      {!isAdmin && <Footer />}
      <ReauthModal
        isOpen={showReauthModal}
        onClose={handleReauthClose}
        onSuccess={handleReauthSuccess}
      />
    </>
  );
}