"use client";

import { useEffect, useState } from "react";
import { User, Shield, Key, BookOpen, Heart, Clock } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { coverUrl, useReadingHistory, type ReadingHistoryItem } from "@/lib/api";
import ReadingStats from "./ReadingStats";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

type MeResponse = {
  user_id: string;
  permissions?: string[];
  mfa?: { enrolled: boolean; verified_recently: boolean; required: boolean };
};

function formatRelative(date: string): string {
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} d`;
  return new Date(date).toLocaleDateString("pt-BR");
}

export default function ProfilePage() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const { data: historyData } = useReadingHistory();
  const history = historyData?.items ?? [];

  useEffect(() => {
    fetch(`${API_URL}/auth/me`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        if (!data.user_id) {
          router.replace("/auth/login");
        } else {
          setMe(data);
        }
      })
      .catch(() => router.replace("/auth/login"))
      .finally(() => setLoading(false));
  }, [router]);

  if (loading) return <div className="p-8 text-muted-foreground">Carregando...</div>;
  if (!me?.user_id) return null;

  const historyItems: ReadingHistoryItem[] = history ?? [];

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="flex flex-col sm:flex-row items-center gap-5 mb-8">
          <div className="flex items-center justify-center w-20 h-20 rounded-2xl bg-primary/10 border border-primary/20">
            <User className="w-10 h-10 text-primary" />
          </div>
          <div className="text-center sm:text-left">
            <h1 className="font-heading text-2xl md:text-3xl font-black text-foreground">Minha conta</h1>
            <p className="text-sm text-muted-foreground mt-1">Gerencie seu perfil e preferências de leitura</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10">
          <Link href="/library" className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/50 transition-colors">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-secondary">
              <BookOpen className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-foreground">Biblioteca</p>
              <p className="text-xs text-muted-foreground">Séries seguidas</p>
            </div>
          </Link>
          <Link href="/favorites" className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/50 transition-colors">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-secondary">
              <Heart className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-foreground">Favoritos</p>
              <p className="text-xs text-muted-foreground">Mangás salvos</p>
            </div>
          </Link>
          <Link href="/profile/historico" className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/50 transition-colors">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-secondary">
              <Clock className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-foreground">Histórico</p>
              <p className="text-xs text-muted-foreground">{historyItems.length} leituras recentes</p>
            </div>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
          <Link href="/account/security" className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/50 transition-colors">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-secondary">
              <Key className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-foreground">Segurança</p>
              <p className="text-xs text-muted-foreground">Senha, MFA e recovery codes</p>
            </div>
          </Link>
          <Link href="/account/sessions" className="bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/50 transition-colors">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-secondary">
              <Shield className="w-4 h-4 text-accent" />
            </div>
            <div>
              <p className="font-heading text-sm font-bold text-foreground">Sessões</p>
              <p className="text-xs text-muted-foreground">Gerenciar dispositivos conectados</p>
            </div>
          </Link>
        </div>

        {me.permissions && me.permissions.length > 0 && (
          <div className="bg-card border border-border rounded-xl p-6">
            <h2 className="font-heading text-lg font-bold text-foreground mb-4">Permissões</h2>
            <div className="flex flex-wrap gap-2">
              {me.permissions.map((p) => (
                <span key={p} className="px-2 py-1 rounded-md bg-secondary text-xs text-muted-foreground">{p}</span>
              ))}
            </div>
          </div>
        )}

        <ReadingStats />
      </div>
    </section>
  );
}