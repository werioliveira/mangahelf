"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { User, LogOut, Shield, Bell } from "lucide-react";
import { useRouter } from "next/navigation";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

export function ProfileDropdown() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<{ user_id: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    fetch(`${API_URL}/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user_id) setUser(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const logout = async () => {
    await fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" });
    setUser(null);
    setOpen(false);
    router.replace("/auth/login");
  };

  if (!user) {
    return (
      <Link href="/auth/login" aria-label="Entrar" className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-xl transition-all">
        <User className="w-4 h-4" />
      </Link>
    );
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-label="Perfil"
        className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-xl transition-all"
      >
        <User className="w-4 h-4" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-48 rounded-xl border border-border bg-card shadow-lg z-50">
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-foreground hover:bg-secondary rounded-t-xl"
          >
            <User className="w-4 h-4" />
            Meu Perfil
          </Link>
          <Link
            href="/me/notificacoes"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm text-foreground hover:bg-secondary"
          >
            <Bell className="w-4 h-4" />
            Notificações
          </Link>
          <button
            onClick={logout}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-400 hover:bg-red-500/10 rounded-b-xl"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      )}
    </div>
  );
}