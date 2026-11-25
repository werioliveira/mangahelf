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

function mapApiToSeries(s: Awaited<ReturnType<typeof fetchSeriesList>>[number]): Series {
  return {
    title: s.title,
    slug: s.slug,
    tagline: s.synopsis,
    synopsis: s.synopsis,
    type: (s.type as Series["type"]) ?? "Manga",
    genres: [],
    rating: 4.5,
    chapters: 0,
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
    apiSeries.slice(0, 6).map(async (s) => {
      const chapters = (await listChaptersBySeries(s.id)) ?? [];
      const latest = chapters[0];
      return {
        series: mapApiToSeries(s),
        chapters: latest
          ? [
              {
                number: latest.number,
                ago: new Date(latest.created_at).toLocaleDateString("pt-BR"),
                isNew: true,
              },
            ]
          : [],
      };
    }),
  );

  const popular = series.slice(0, 5);

  return (
    <>
      <HeroCarousel items={featured} />
      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <Top10 items={top10} />
        </div>
      </section>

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
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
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
    </>
  );
}
