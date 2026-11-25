"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { useThemeSettings } from "@/lib/api";

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");
  const { data: theme } = useThemeSettings();

  // Intercepta respostas 401 globalmente e redireciona para o login
  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>): Promise<Response> => {
      const res = await originalFetch(...args);
      if (res.status === 401) {
        window.location.href = "/auth/login";
      }
      return res;
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  // Injetar cores do CMS como CSS variables no <html>
  useEffect(() => {
    if (!theme) return;
    const root = document.documentElement;
    root.style.setProperty("--theme-primary", theme.primary);
    root.style.setProperty("--theme-secondary", theme.secondary);
    root.style.setProperty("--theme-accent", theme.accent);
  }, [theme]);

  return (
    <>
      {!isAdmin && <Header />}
      <main className={`min-h-screen ${isAdmin ? "bg-slate-50 text-slate-900" : "bg-background"}`}>
        {children}
      </main>
      {!isAdmin && <Footer />}
    </>
  );
}
