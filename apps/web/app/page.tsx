import React from "react";
import { History, Sparkles } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { HeroCarousel } from "@/components/HeroCarousel";
import { Top10 } from "@/components/Top10";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import { UpdateCard } from "@/components/UpdateCard";
import { PopularList } from "@/components/PopularList";
import { RecommendedForYou } from "@/components/RecommendedForYou";
import { coverUrl, fetchRanking, fetchSeriesList, listChaptersBySeries, isMaintenanceMode, getHomepageSections } from "@/lib/api.server";
import { MaintenanceScreen } from "@/components/MaintenanceScreen";
import { Stagger, StaggerItem } from "@/components/motion-primitives";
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
    rating: Number(s.rating_avg ?? 0),
      chapters: s.chapter_count ?? 0,
    cover: s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? "" : "",
    views: "—",
  };
}

export default async function HomePage() {
  if (await isMaintenanceMode()) {
    return <MaintenanceScreen />;
  }

  const apiSeries = (await fetchSeriesList(true)) ?? [];
  const series = apiSeries.map(mapApiToSeries);

  const featured = series.slice(0, 3);

  // Top 10 dinâmico baseado no ranking semanal real de views.
  const weekly = (await fetchRanking("weekly", 10))?.results ?? [];
  const top10Popular = weekly.map((s, i) => ({
    rank: i + 1,
    series: {
      slug: s.slug,
      title: s.title,
      tagline: s.synopsis,
      synopsis: s.synopsis,
      type: (s.type as Series["type"]) ?? "Manga",
      genres: [],
      rating: Number(s.rating_avg ?? 0),
      chapters: s.chapter_count,
      cover: s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? "" : "",
      views: String(s.views),
    },
  }));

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
          isNew: ch.is_new ?? i === 0,
          access: ch.access,
          publicAt: ch.public_at,
        })),
        latestAt: chapters[0]?.created_at ?? s.created_at,
      };
    }),
  );
  updates.sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());

  const sections = await getHomepageSections();
  const enabled = new Set(sections.filter((s) => s.enabled).map((s) => s.key));

  const sectionNodes: Record<string, React.ReactNode> = {
    hero: (
      <>
        <HeroCarousel items={featured} />
        <Divider />
      </>
    ),
    latest: (
      <>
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
                <Stagger className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                  {updates.map((u) => (
                    <StaggerItem key={u.series.slug}>
                      <UpdateCard series={u.series} chapters={u.chapters} />
                    </StaggerItem>
                  ))}
                </Stagger>
              </div>
              {enabled.has("popular") && (
                <div className="w-full lg:w-80 flex-shrink-0">
                  <PopularList />
                </div>
              )}
            </div>
          </div>
        </section>
        <Divider />
      </>
    ),
    popular: (
      <>
        <section className="relative py-8 md:py-12">
          <div className="max-w-[1400px] mx-auto px-6">
            <Top10 items={top10Popular} />
          </div>
        </section>
        <Divider />
      </>
    ),
    recommended: <RecommendedForYou />,
  };

  // Renderiza as secoes habilitadas na ordem configurada. "popular" e embutida
  // na secao "latest" (barra lateral), entao nao renderiza standalone.
  const ordered = sections.filter((s) => s.enabled && s.key !== "popular" && sectionNodes[s.key]);

  return <>{ordered.map((s) => <React.Fragment key={s.key}>{sectionNodes[s.key]}</React.Fragment>)}</>;
}
