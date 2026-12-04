"use client";

import Link from "next/link";
import Image from "next/image";
import { Tag, Sparkles } from "lucide-react";
import { SectionHeader, Divider } from "./SectionHeader";
import { useSimilarSeries } from "@/lib/api";
import type { RecommendedSeries } from "@/lib/api";
import { coverUrl } from "@/lib/api-types";

function SimilarSeriesCard({ series }: { series: RecommendedSeries }) {
  const cover = series.coverUrl || (series.id ? coverUrl(series.id) : null);

  return (
    <Link className="block" href={`/manga/${series.slug}`}>
      <div className="group flex-shrink-0 w-[140px] md:w-[160px]">
        <div className="relative">
          <div className="relative w-full aspect-cover rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15 bg-card">
            {cover ? (
              <Image
                src={cover}
                alt={series.title}
                fill
                sizes="160px"
                className="object-cover group-hover:scale-105 transition-transform duration-500"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-muted">
                <Sparkles className="w-12 h-12 text-muted-foreground/50" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            <div className="absolute top-2 right-2">
              <span className="px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                {series.chapterCount} CAPS
              </span>
            </div>
          </div>
          <h3 className="mt-3 text-sm font-semibold text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
            {series.title}
          </h3>
          {series.tags && series.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {series.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-semibold rounded-full border"
                  style={{ backgroundColor: `${tag.color}20`, borderColor: `${tag.color}60`, color: tag.color }}
                >
                  <Tag className="w-2.5 h-2.5" />
                  {tag.label}
                </span>
              ))}
              {series.tags.length > 3 && (
                <span className="inline-flex items-center px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">
                  +{series.tags.length - 3}
                </span>
              )}
            </div>
          )}
          <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary/50 border border-border">
              <Sparkles className="w-3 h-3 text-amber-400" />
              {series.reason}
            </span>
            {series.ratingAvg && (
              <span className="flex items-center gap-1">
                ★ {series.ratingAvg.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}

function SimilarSeriesSkeleton() {
  return (
    <div className="flex-shrink-0 w-[140px] md:w-[160px]">
      <div className="relative w-full aspect-cover rounded-xl overflow-hidden bg-muted animate-pulse" />
      <div className="mt-3 h-4 w-3/4 bg-muted rounded animate-pulse" />
      <div className="mt-2 h-3 w-1/2 bg-muted rounded animate-pulse" />
      <div className="mt-2 h-3 w-1/3 bg-muted rounded animate-pulse" />
    </div>
  );
}

interface SimilarSeriesProps {
  seriesId: string;
}

export function SimilarSeries({ seriesId }: SimilarSeriesProps) {
  const { data, isLoading, error } = useSimilarSeries(seriesId, 12);

  if (isLoading) {
    return (
      <section className="relative py-8 md:py-12" aria-labelledby="similar-heading">
        <Divider />
        <div className="max-w-[1400px] mx-auto px-6">
          <SectionHeader
            icon={Sparkles}
            tone="accent"
            title="SÉRIES SEMELHANTES"
            subtitle="Baseado em gênero e tags"
          />
          <div className="flex gap-4 overflow-x-auto pb-4 -mx-6 px-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <SimilarSeriesSkeleton key={i} />
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error || !data?.items?.length) {
    return null;
  }

  return (
    <section className="relative py-8 md:py-12" aria-labelledby="similar-heading">
      <Divider />
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader
          icon={Sparkles}
          tone="accent"
          title="SÉRIES SEMELHANTES"
          subtitle="Baseado em gênero e tags"
        />
        <div className="flex gap-4 overflow-x-auto pb-4 -mx-6 px-6">
          {data.items.map((series) => (
            <SimilarSeriesCard key={series.id} series={series} />
          ))}
        </div>
      </div>
    </section>
  );
}