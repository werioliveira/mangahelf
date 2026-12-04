"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Countdown } from "./Countdown";
import { StarRating } from "./StarRating";
import { Star } from "lucide-react";

export interface ManhwaCardProps {
  series: {
    slug: string;
    title: string;
    cover: string;
    type: string;
    rating: number;
  };
  chapters: { number: number; ago: string; isNew: boolean; access?: string; publicAt?: string | null }[];
}

/** "há 5 min", "há 3 h", "há 2 dias" ou a data, se for mais antigo. */
function formatWhen(value: string): string {
  if (!value) return "Recentemente";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "Recentemente";

  const diff = Date.now() - d.getTime();
  if (diff < 0) return "Recentemente";

  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `há ${days} ${days === 1 ? "dia" : "dias"}`;
  return d.toLocaleDateString("pt-BR");
}

export function UpdateCard({ series, chapters }: ManhwaCardProps) {
  const [coverFailed, setCoverFailed] = useState(false);
  const list = (chapters ?? []).slice(0, 3);
  const showCover = Boolean(series.cover) && !coverFailed;

  return (
    <article className="group/card flex h-full flex-col overflow-hidden rounded-lg border border-[#17263b] bg-[#080d16] transition-colors duration-200 hover:border-[rgba(56,189,248,0.4)]">
      {/* ---------- Capa + título ---------- */}
      <Link
        href={`/manga/${series.slug}`}
        className="block outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] focus-visible:ring-inset"
      >
        <div className="relative aspect-cover w-full overflow-hidden bg-[#0b1424]">
          {showCover ? (
            <Image
              src={series.cover}
              alt={`Capa de ${series.title}`}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, (max-width: 1280px) 25vw, 20vw"
              className="object-cover transition-transform duration-700 ease-out group-hover/card:scale-[1.02]"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <div
              aria-hidden="true"
              className="absolute inset-0 grid place-items-center bg-gradient-to-br from-primary/30 via-secondary to-background text-5xl font-extrabold text-white/25"
            >
              {series.title.charAt(0)}
            </div>
          )}

          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(to top, #080d16 0%, rgba(8,13,22,0.72) 38%, transparent 75%)",
            }}
          />

          <span className="absolute left-2 top-2 rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-primary-foreground">
            {series.type}
          </span>

          {list[0]?.isNew && (
            <span className="absolute right-2 top-2 rounded-md bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-accent-foreground">
              Novo
            </span>
          )}

          <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md border border-[rgba(56,189,248,0.2)] bg-[rgba(8,13,22,0.85)] px-1.5 py-0.5">
            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
            <span className="text-[11px] font-bold text-[#e0f2fe]">{series.rating.toFixed(1)}</span>
          </div>
        </div>

        <div className="px-4 pb-3 pt-4">
          <h3 className="line-clamp-2 text-[17px] font-bold leading-snug text-[#e6f0ff] transition-colors group-hover/card:text-white">
            {series.title}
          </h3>
        </div>
      </Link>

      {/* ---------- Capítulos (cada um com hover próprio) ---------- */}
      {list.length > 0 && (
        <ul className="mt-auto flex flex-col gap-1.5 px-4 pb-4">
          {list.map((c, i) => {
            const latest = i === 0;

            return (
              <li key={c.number}>
                <Link
                  href={`/manga/${series.slug}/capitulos/${c.number}`}
                  aria-label={`${series.title}, capítulo ${c.number}`}
                  className={[
                    "group/chap flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5",
                    "outline-none transition-colors duration-150",
                    "focus-visible:ring-2 focus-visible:ring-[#38bdf8]",
                    latest
                      ? "border-[rgba(56,189,248,0.35)] bg-[rgba(30,64,175,0.28)] hover:border-[rgba(56,189,248,0.5)] hover:bg-[rgba(30,64,175,0.4)]"
                      : "border-transparent hover:border-[rgba(56,189,248,0.2)] hover:bg-[rgba(56,189,248,0.08)]",
                  ].join(" ")}
                >
                  <span
                    className={[
                      "shrink-0 whitespace-nowrap text-[13px] transition-colors",
                      latest
                        ? "font-bold text-[#e0f2fe] group-hover/chap:text-white"
                        : "text-[#64748b] group-hover/chap:text-[#e0f2fe]",
                    ].join(" ")}
                  >
              Cap. {c.number}
            </span>

                  <span className="flex min-w-0 items-center gap-0.5">
                    <span
                      suppressHydrationWarning
                      className={[
                        "min-w-0 truncate text-right text-[12px] transition-colors",
                        latest
                          ? "text-[#7dd3fc] group-hover/chap:text-[#bae6fd]"
                          : i === 1
                          ? "text-[#38bdf8] group-hover/chap:text-[#7dd3fc]"
                          : "text-[#475569] group-hover/chap:text-[#94a3b8]",
                      ].join(" ")}
                    >
                      {c.access === "early" && c.publicAt && new Date(c.publicAt) > new Date() ? <Countdown to={c.publicAt} /> : c.ago}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}