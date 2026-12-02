import type { Metadata } from "next";
import { LibraryBig } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { LibraryBrowser } from "@/components/LibraryBrowser";
import { fetchSeriesList, type Series as ApiSeries } from "@/lib/api.server";
import type { Series } from "@/lib/data";

export const metadata: Metadata = {
  title: "Biblioteca",
  description: "Todos os manhwas, manhuas e mangas do MangaShelf.",
};

function mapApiToData(s: ApiSeries): Series {
  return {
    title: s.title,
    slug: s.slug,
    tagline: s.synopsis,
    synopsis: s.synopsis,
    type: (s.type as Series["type"]) ?? "Manga",
    status: s.status ?? "ongoing",
    access: s.access ?? "free",
    genres: [],
    rating: s.rating_avg ?? 0,
    chapters: s.chapter_count ?? 0,
    cover: s.cover_storage_key ? `http://localhost:8081/insecure/plain/s3://mangashelf/${s.cover_storage_key}` : "",
    views: "—",
  };
}

export default async function LibraryPage() {
  const apiSeries = (await fetchSeriesList(true)) ?? [];
  const series = apiSeries.map(mapApiToData);

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader icon={LibraryBig} tone="primary" title="BIBLIOTECA" subtitle={`${series.length} títulos na coleção`} />
        <LibraryBrowser series={series} />
      </div>
    </section>
  );
}
