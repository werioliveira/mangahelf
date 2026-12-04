import Link from "next/link";
import Image from "next/image";
import { Tag } from "lucide-react";
import type { Series, ContentTag } from "@/lib/data";

const CATEGORY_ICON: Record<string, any> = {
  genre: Tag,
  content_warning: Tag,
  theme: Tag,
};

function TagBadge({ tag }: { tag: ContentTag }) {
  const Icon = CATEGORY_ICON[tag.category] || Tag;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-semibold rounded-full border" style={{ backgroundColor: `${tag.color}20`, borderColor: `${tag.color}60`, color: tag.color }}>
      <Icon className="h-2 w-2" />
      {tag.label}
    </span>
  );
}

export function CoverCard({ series, rank }: { series: Series; rank?: number }) {
  return (
    <div className="group flex-shrink-0 w-[140px] md:w-[160px]">
      <Link className="block" href={`/manga/${series.slug}`}>
        <div className="relative">
          <div className="relative w-full aspect-cover rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15 bg-card">
            {series.cover ? (
              <Image
                src={series.cover}
                alt={series.title}
                fill
                sizes="160px"
                className="object-cover group-hover:scale-105 transition-transform duration-500"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
            {series.is_new && (
              <span className="absolute left-2 top-2 rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary-foreground">
                Novo
              </span>
            )}
            {rank != null && (
              <div className="absolute -bottom-2 -left-2 z-10">
                <span className="font-heading text-5xl md:text-6xl font-black leading-none rank-stroke">{rank}</span>
              </div>
            )}
            <div className="absolute top-2 right-2">
              <span className="px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                {series.chapters} CAPS
              </span>
            </div>
          </div>
           <h3 className="mt-3 text-sm font-semibold text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
            {series.title}
          </h3>
          {series.tags && series.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {series.tags.slice(0, 3).map((tag) => (
                <TagBadge key={tag.id} tag={tag} />
              ))}
              {series.tags.length > 3 && (
                <span className="inline-flex items-center px-2 py-0.5 text-[9px] font-semibold text-muted-foreground">
                  +{series.tags.length - 3}
                </span>
              )}
            </div>
          )}
          {series.rating ? (
            <p className="text-xs text-muted-foreground mt-1">★ {series.rating.toFixed(1)}</p>
          ) : null}
        </div>
      </Link>
    </div>
  );
}
