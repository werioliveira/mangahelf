"use client";

import { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import type { Period } from "@/lib/data";
import { RankRow } from "./RankRow";
import { fetchRanking, type RankingSeries } from "@/lib/api";

const tabs: { id: Period; label: string }[] = [
  { id: "weekly", label: "Semanal" },
  { id: "daily", label: "Diário" },
  { id: "monthly", label: "Mensal" },
];

const TOP_LIMIT = 10;

export function PopularList() {
  const [period, setPeriod] = useState<Period>("daily");
  const [results, setResults] = useState<RankingSeries[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data = await fetchRanking(period, TOP_LIMIT);
        if (!cancelled) setResults((data.results ?? []).slice(0, TOP_LIMIT));
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [period]);

  return (
    <div className="w-full flex-shrink-0 min-w-[280px]">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive">
          <TrendingUp className="w-5 h-5" />
        </div>
        <h2 className="font-heading text-xl font-black text-foreground tracking-tight">POPULARES</h2>
      </div>

      <div className="flex gap-1 p-1 bg-secondary rounded-xl mb-4">
        {tabs.map((t) => {
          const active = t.id === period;
          return (
            <button
              key={t.id}
              onClick={() => setPeriod(t.id)}
              className={`relative flex-1 py-2 text-xs font-semibold rounded-lg transition-all duration-300 ${
                active ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {active && <span className="absolute inset-0 bg-primary rounded-lg" />}
              <span className="relative z-10">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        {loading ? (
          <div className="p-6 flex flex-col gap-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-secondary/50 animate-pulse" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="p-6 text-center text-muted-foreground text-sm">
            Nenhuma leitura neste período
          </div>
        ) : (
          results.map((s, i) => (
            <RankRow
              key={s.slug}
              series={{
                slug: s.slug,
                title: s.title,
                tagline: s.synopsis,
                synopsis: s.synopsis,
                type: (s.type as any) ?? "Manga",
                genres: [],
                rating: s.rating_avg ?? 0,
                chapters: s.chapter_count ?? 0,
                cover: s.cover_storage_key ? `http://localhost:8081/insecure/plain/s3://mangashelf/${s.cover_storage_key}` : "",
                views: String(s.views),
              }}
              rank={i + 1}
            />
          ))
        )}
      </div>
    </div>
  );
}
