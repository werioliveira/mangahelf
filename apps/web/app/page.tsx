import { History } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { HeroCarousel } from "@/components/HeroCarousel";
import { Top10 } from "@/components/Top10";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import { UpdateCard } from "@/components/UpdateCard";
import { PopularList } from "@/components/PopularList";
import { coverUrl, fetchSeriesList, listChaptersBySeries } from "@/lib/api.server";
import type { Series, Chapter } from "@/lib/data";

type ChapterMini = Chapter;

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

function mapApiToSeries(s: Awaited<ReturnType<typeof fetchSeriesList>>[number]): Series {
  return {
    title: s.title,
    slug: s.slug,
    tagline: s.synopsis,
    synopsis: s.synopsis,
    type: (s.type as Series["type"]) ?? "Manga",
    genres: [],
    rating: 4.5,
      chapters: s.chapter_count ?? 0,
    cover: s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? "" : "",
    views: "—",
  };
}

export default async function HomePage() {
  const apiSeries = (await fetchSeriesList(true)) ?? [];
  const series = apiSeries.map(mapApiToSeries);

  const featured = series.slice(0, 3);
  const top10 = series.slice(0, 10).map((s, i) => ({ rank: i + 1, series: s }));

  // Buscar o capítulo mais recente de cada série para a seção de atualizações.
  const updates = await Promise.all(
    apiSeries.slice(0, 16).map(async (s) => {
      const chapters = (await listChaptersBySeries(s.id)) ?? [];
      // Ordena por número (desc) para exibir os capítulos mais altos primeiro,
      // independentemente da ordem de upload/criação.
      const byNumber = [...chapters].sort((a, b) => b.number - a.number);
      return {
        series: mapApiToSeries(s),
        chapters: byNumber.slice(0, 3).map((ch, i) => ({
          number: ch.number,
          ago: relativeTime(ch.created_at),
          isNew: i === 0,
          access: ch.access,
          publicAt: ch.public_at,
        })),
        latestAt: chapters[0]?.created_at ?? s.created_at,
      };
    }),
  );
  updates.sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());

  const popular = series.slice(0, 5);

  return (
    <>
      <HeroCarousel items={featured} />
      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <div className="flex flex-col lg:flex-row gap-8">
            <div className="flex-1 min-w-0">
              <SectionHeader
                icon={History}
                tone="accent"
                title="RECENTEMENTE ATUALIZADAS"
                subtitle="Últimos capítulos lançados"
              />
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                {updates.map((u) => (
                  <UpdateCard key={u.series.slug} series={u.series} chapters={u.chapters} />
                ))}
              </div>
            </div>
            <div className="w-full lg:w-80 flex-shrink-0">
              <PopularList data={{ daily: popular, weekly: popular, monthly: popular }} />
            </div>
          </div>
        </div>
      </section>

      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <Top10 items={top10} />
        </div>
      </section>
    </>
  );
}
