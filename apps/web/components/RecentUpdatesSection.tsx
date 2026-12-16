"use client";

import { useState, useEffect } from "react";
import { History } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { UpdateCard } from "@/components/UpdateCard";
import { UpdateCardSkeleton } from "@/components/UpdateCardSkeleton";
import { Stagger, StaggerItem } from "@/components/motion-primitives";
import { Pagination } from "@/components/Pagination";
import { fetchAuth } from "@/lib/api";

const UPDATES_PER_PAGE = 16;

function relativeTime(iso: string): string {
  if (!iso) return "agora";
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60000) return "agora";
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

interface SearchSeriesResult {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  access: string;
  group_id: string | null;
  rank: number;
  chapters: number;
  type: string;
  status: string;
  rating: number;
  cover_url: string;
  tags?: Array<{ category: string; label: string }>;
}

interface SearchSeriesResponse {
  query: string;
  limit: number;
  offset: number;
  total: number;
  next_cursor: string;
  results: SearchSeriesResult[];
}

interface Chapter {
  id: string;
  series_id: string;
  number: number;
  title: string;
  page_count: number;
  access: string;
  is_new: boolean;
  public_at: string | null;
  created_at: string;
}

function mapSearchResultToSeries(s: SearchSeriesResult) {
  return {
    slug: s.slug,
    title: s.title,
    tagline: s.synopsis,
    synopsis: s.synopsis,
    type: (s.type as "Manga" | "Manhwa" | "Manhua") ?? "Manga",
    genres: s.tags?.filter((t) => t.category === "genre").map((t) => t.label) ?? [],
    rating: Number(s.rating ?? 0),
    chapters: s.chapters ?? 0,
    cover: s.cover_url ?? "",
    views: String(s.rank),
    tags: s.tags,
    is_new: s.rank === 1,
  };
}

export function RecentUpdatesSection() {
  const [page, setPage] = useState(1);
  const [updates, setUpdates] = useState<Array<{
    series: ReturnType<typeof mapSearchResultToSeries>;
    chapters: Array<{ number: number; ago: string; isNew: boolean; access: string; publicAt?: string }>;
    latestAt: string;
  }>>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFirstLoad, setIsFirstLoad] = useState(true);

  async function fetchUpdates(pageNum: number) {
    setIsLoading(true);
    setError(null);
    try {
      const offset = (pageNum - 1) * UPDATES_PER_PAGE;
      const params = new URLSearchParams();
      params.set("limit", String(UPDATES_PER_PAGE));
      params.set("offset", String(offset));
      params.set("public_only", "true");
      params.set("sort", "updated");
      
      const res = await fetchAuth(`/search?${params}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const result: SearchSeriesResponse = await res.json();
      
      const updatesData = await Promise.all(
        result.results.slice(0, UPDATES_PER_PAGE).map(async (s) => {
          const chaptersRes = await fetchAuth(`/chapters?series_id=${encodeURIComponent(s.id)}`);
          const chapters: Chapter[] = chaptersRes.ok ? await chaptersRes.json() : [];
          const byNumber = [...chapters].sort((a: Chapter, b: Chapter) => b.number - a.number);
          return {
            series: mapSearchResultToSeries(s),
            chapters: byNumber.slice(0, 3).map((ch: Chapter, i: number) => ({
              number: ch.number,
              ago: relativeTime(ch.created_at),
              isNew: ch.is_new ?? i === 0,
              access: ch.access,
              publicAt: ch.public_at ?? undefined,
            })),
            latestAt: chapters[0]?.created_at ?? "",
          };
        }),
      );
      updatesData.sort((a: typeof updatesData[0], b: typeof updatesData[0]) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());
      
      setUpdates(updatesData);
      setTotalPages(Math.max(1, Math.ceil(result.total / UPDATES_PER_PAGE)));
    } catch (err) {
      setError("Falha ao carregar atualizações");
      console.error(err);
    } finally {
      setIsLoading(false);
      setIsFirstLoad(false);
    }
  }

  useEffect(() => {
    fetchUpdates(page);
  }, [page]);

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader
          icon={History}
          tone="accent"
          title="RECENTEMENTE ATUALIZADAS"
          subtitle="Últimos capítulos lançados"
        />
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4" role="status" aria-label="Carregando atualizações">
            {Array.from({ length: UPDATES_PER_PAGE }).map((_, i) => (
              <UpdateCardSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-6 text-destructive text-sm">
            {error}
          </div>
        ) : (
          <>
            <Stagger className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4" animateOnce={isFirstLoad}>
              {updates.map((u) => (
                <StaggerItem key={u.series.slug}>
                  <UpdateCard series={u.series} chapters={u.chapters} />
                </StaggerItem>
              ))}
            </Stagger>
            {totalPages > 1 && (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}