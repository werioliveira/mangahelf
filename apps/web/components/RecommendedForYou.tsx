"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { Sparkles } from "lucide-react";
import { SectionHeader, Divider } from "./SectionHeader";
import { useRecommendationsForUser, useUserMe } from "@/lib/api";
import type { RecommendedSeries } from "@/lib/api";
import { coverUrl } from "@/lib/api-types";

const CARD_WIDTH = "w-[140px] md:w-[160px]";

function RecommendationCard({ series }: { series: RecommendedSeries }) {
  const cover = series.coverUrl || (series.id ? coverUrl(series.id) : null);
  const hasRating = typeof series.ratingAvg === "number" && series.ratingAvg > 0;

  return (
    <Link
      href={`/manga/${series.slug}`}
      className={`group block shrink-0 snap-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${CARD_WIDTH}`}
    >
      {/* Capa */}
      <div className="relative aspect-cover w-full overflow-hidden rounded-xl bg-card shadow-md shadow-black/20 ring-1 ring-white/5 transition-shadow duration-300 group-hover:ring-white/15">
        {cover ? (
          <Image
            src={cover}
            alt={series.title}
            fill
            sizes="160px"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-muted">
            <Sparkles className="h-10 w-10 text-muted-foreground/50" />
          </div>
        )}
        <span className="absolute right-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
          {series.chapterCount} CAPS
        </span>
      </div>

      {/* Título */}
      <h3 className="mt-3 line-clamp-2 min-h-[2.5em] text-sm font-semibold leading-tight text-foreground transition-colors group-hover:text-primary">
        {series.title}
      </h3>

      {/* Motivo + nota */}
      <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
        {hasRating && <span className="shrink-0">★ {series.ratingAvg!.toFixed(1)}</span>}
        <span className="flex min-w-0 items-center gap-1">
          <Sparkles className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
          <span className="truncate">{series.reason}</span>
        </span>
      </div>

      {/* Tags */}
      {series.tags && series.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {series.tags.slice(0, 3).map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[9px] font-semibold text-muted-foreground"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: tag.color }}
                aria-hidden="true"
              />
              {tag.label}
            </span>
          ))}
          {series.tags.length > 3 && (
            <span className="inline-flex items-center px-1 py-0.5 text-[9px] font-semibold text-muted-foreground">
              +{series.tags.length - 3}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}

function RecommendationSkeleton() {
  return (
    <div className={`shrink-0 ${CARD_WIDTH}`}>
      <div className="aspect-cover w-full animate-pulse rounded-xl bg-muted" />
      <div className="mt-3 h-4 w-3/4 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-muted" />
    </div>
  );
}

function RecommendedSection({ children }: { children: ReactNode }) {
  return (
    <section className="relative py-8 md:py-12" aria-label="Recomendados para você">
      <Divider />
      <div className="mx-auto max-w-[1400px] px-6">
        <SectionHeader
          icon={Sparkles}
          tone="accent"
          title="RECOMENDADOS PARA VOCÊ"
          subtitle="Baseado no seu histórico e avaliações"
        />
        <div className="-mx-6 flex snap-x gap-4 overflow-x-auto px-6 pb-4 scroll-px-6">{children}</div>
      </div>
    </section>
  );
}

export function RecommendedForYou() {
  const { data: user } = useUserMe();
  const { data, isLoading, error } = useRecommendationsForUser(12);

  if (!user) {
    return null;
  }

  if (isLoading) {
    return (
      <RecommendedSection>
        {Array.from({ length: 6 }).map((_, i) => (
          <RecommendationSkeleton key={i} />
        ))}
      </RecommendedSection>
    );
  }

  if (error || !data?.items?.length) {
    return null;
  }

  return (
    <RecommendedSection>
      {data.items.map((series) => (
        <RecommendationCard key={series.id} series={series} />
      ))}
    </RecommendedSection>
  );
}