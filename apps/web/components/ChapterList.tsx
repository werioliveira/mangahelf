"use client";

import useSWR from "swr";
import Link from "next/link";
import { ChevronRight, Clock, Zap, Check } from "lucide-react";
import { API_URL } from "@/lib/api";
import type { Chapter } from "@/lib/api-types";
import { Countdown } from "@/components/Countdown";

type ChapterListProps = {
  seriesId: string;
  seriesSlug: string;
  sort: string;
  search: string | undefined;
  readChapterIds: Set<string>;
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

const NEW_BADGE_TTL_HOURS = 12;

function chapterWithinTtl(createdAt: string | undefined, ttlHours: number): boolean {
  if (!createdAt) return false;
  const diffHours = (Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60);
  return diffHours >= 0 && diffHours <= ttlHours;
}

export function ChapterList({ seriesId, seriesSlug, sort, search, readChapterIds }: ChapterListProps) {
  const { data, isLoading, error } = useSWR<Chapter[]>(
    seriesId ? `/chapters?series_id=${encodeURIComponent(seriesId)}` : null,
    async (url: string) => {
      const res = await fetch(`${API_URL}${url}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );

  let chapters = (data ?? []) as Chapter[];

  if (search) {
    const num = Number(search);
    if (!Number.isNaN(num)) {
      chapters = chapters.filter((c) => c.number === num);
    }
  }

  chapters.sort((a, b) => (sort === "asc" ? a.number - b.number : b.number - a.number));

  if (isLoading) {
    return (
      <div className="max-h-[520px] overflow-y-auto divide-y divide-border/60 py-8">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="flex items-center justify-between px-5 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-4 w-24 animate-pulse rounded-md bg-secondary/50" />
              <div className="mt-2 h-4 w-48 animate-pulse rounded-md bg-secondary/50" />
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <div className="h-4 w-20 animate-pulse rounded-md bg-secondary/50" />
              <ChevronRight className="h-4 w-4 text-muted-foreground/40" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Não foi possível carregar os capítulos.
      </div>
    );
  }

  if (chapters.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Nenhum capítulo publicado ainda.
      </div>
    );
  }

  return (
    <div className="max-h-[520px] overflow-y-auto divide-y divide-border/60">
      {chapters.map((c) => {
        const early = c.access === "early" && c.public_at;
        const isRead = readChapterIds.has(c.id);
        const isNew = c.is_new && !isRead && chapterWithinTtl(c.created_at, NEW_BADGE_TTL_HOURS);
        return (
          <Link
            key={c.id}
            href={`/manga/${seriesSlug}/capitulos/${c.number}`}
            className="group flex items-center justify-between px-5 py-3.5 hover:bg-secondary/50 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              {isNew && (
                <span className="flex-shrink-0 flex items-center gap-1 px-2 py-0.5 text-[10px] font-black text-accent bg-accent/10 border border-accent/20 rounded-md">
                  <Zap className="w-2.5 h-2.5" />
                  NOVO
                </span>
              )}
              <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                Capítulo {c.number}
              </span>
              {isRead && (
                <span className="flex-shrink-0 flex items-center justify-center w-5 h-5 text-emerald-400" aria-label="Lido">
                  <Check className="w-4 h-4" />
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              {early && <Countdown to={c.public_at!} />}
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="w-3 h-3" />
                {fmtDate(c.created_at)}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground/40 transition-colors group-hover:text-primary" />
            </div>
          </Link>
        );
      })}
    </div>
  );
}
