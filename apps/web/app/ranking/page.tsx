import type { Metadata } from "next";
import { Trophy } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { RankRow } from "@/components/RankRow";
import { fetchSeriesList, type Series as ApiSeries } from "@/lib/api.server";
import type { Series } from "@/lib/data";

export const metadata: Metadata = {
  title: "Ranking",
  description: "Os títulos mais lidos da semana no MangaShelf.",
};

function mapApiToData(s: ApiSeries): Series {
  return {
    title: s.title,
    slug: s.slug,
    tagline: s.synopsis,
    synopsis: s.synopsis,
    type: (s.type as Series["type"]) ?? "Manga",
    genres: [],
    rating: 4.5,
    chapters: 0,
    cover: s.cover_storage_key ? `http://localhost:8081/insecure/plain/s3://mangashelf/${s.cover_storage_key}` : "",
    views: "—",
  };
}

export default async function RankingPage() {
  const apiSeries = (await fetchSeriesList(true)) ?? [];
  const rankedApi = [...apiSeries].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const series = rankedApi.map(mapApiToData);

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader icon={Trophy} tone="destructive" title="RANKING 🏆" subtitle="Mais lidos de todos os tempos" />
        <div className="max-w-3xl mx-auto lg:mx-0">
          <div className="bg-card rounded-xl border border-border overflow-hidden">
            {series.map((s, i) => (
              <RankRow key={s.slug} series={s} rank={i + 1} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
