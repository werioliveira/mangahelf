import { History } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import {
  coverUrl,
  fetchSeriesList,
  fetchSeriesBySlug,
  listChaptersBySeries,
  type Series,
} from "@/lib/api.server";

type ChapterMini = { number: number; state: string; access: string };

export default async function HomePage() {
  const series = (await fetchSeriesList(true)) ?? [];

  const featured = series.slice(0, 3);
  const top10 = series.slice(0, 10);

  // Buscar o capítulo mais recente de cada série para a seção de atualizações.
  const updates: { slug: string; title: string; cover: string | null; chapter: ChapterMini | null }[] = [];
  for (const s of series.slice(0, 6)) {
    const chapters = (await listChaptersBySeries(s.id)) ?? [];
    const latest = chapters[0];
    updates.push({
      slug: s.slug,
      title: s.title,
      cover: s.cover_storage_key ? coverUrl(s.cover_storage_key) : null,
      chapter: latest
        ? { number: latest.number, state: latest.state, access: latest.access }
        : null,
    });
  }

  const popular = series.slice(0, 5);

  return (
    <>
      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <SectionHeader icon={History} tone="accent" title="EM DESTAQUE" />
          <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
            {featured.map((s) => (
              <Link key={s.slug} href={`/manga/${s.slug}`} className="group block">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15">
                  {s.cover_storage_key ? (
                    <Image
                      src={coverUrl(s.cover_storage_key)!}
                      alt={s.title}
                      fill
                      sizes="(max-width: 768px) 208px, 256px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-secondary flex items-center justify-center">
                      <History className="w-12 h-12 text-muted-foreground/50" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                    {s.access === "vip_only" ? "VIP" : "Público"}
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-semibold text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                  {s.title}
                </h3>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <SectionHeader icon={History} tone="accent" title="TOP 10" subtitle="Séries mais populares" />
          <div className="grid gap-4 md:grid-cols-5 lg:grid-cols-10">
            {top10.map((s, i) => (
              <Link key={s.slug} href={`/manga/${s.slug}`} className="group block">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15">
                  {s.cover_storage_key ? (
                    <Image
                      src={coverUrl(s.cover_storage_key)!}
                      alt={s.title}
                      fill
                      sizes="(max-width: 768px) 100vw, 120px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-secondary flex items-center justify-center">
                      <History className="w-10 h-10 text-muted-foreground/50" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute inset-0 flex items-center justify-center w-full h-full text-xs font-black text-white bg-black/40">
                    #{i + 1}
                  </span>
                  <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                    {s.access === "vip_only" ? "VIP" : "Público"}
                  </span>
                </div>
                <h3 className="mt-2 text-xs font-semibold text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                  {s.title}
                </h3>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <SectionHeader icon={History} tone="accent" title="RECENTEMENTE ATUALIZADAS" subtitle="Últimos capítulos lançados" />
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {updates.map((u) => (
              <Link key={u.slug} href={`/manga/${u.slug}`} className="block">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5">
                  {u.cover ? (
                    <Image src={u.cover} alt={u.title} fill sizes="(max-width: 768px) 208px, 256px" className="object-cover" />
                  ) : (
                    <div className="w-full h-full bg-secondary flex items-center justify-center">
                      <History className="w-12 h-12 text-muted-foreground/50" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                </div>
                <h3 className="mt-2 text-sm font-semibold text-foreground leading-tight line-clamp-1">{u.title}</h3>
                {u.chapter ? (
                  <p className="text-xs text-muted-foreground">Capítulo {u.chapter.number}</p>
                ) : null}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <Divider />

      <section className="relative py-8 md:py-12">
        <div className="max-w-[1400px] mx-auto px-6">
          <SectionHeader icon={History} tone="accent" title="POPULARES" subtitle="Mais lidas" />
          <div className="grid gap-4 md:grid-cols-5 lg:grid-cols-8">
            {popular.map((s) => (
              <Link key={s.slug} href={`/manga/${s.slug}`} className="group block">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15">
                  {s.cover_storage_key ? (
                    <Image
                      src={coverUrl(s.cover_storage_key)!}
                      alt={s.title}
                      fill
                      sizes="(max-width: 768px) 150px, 180px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-secondary flex items-center justify-center">
                      <History className="w-10 h-10 text-muted-foreground/50" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                    {s.access === "vip_only" ? "VIP" : "Público"}
                  </span>
                </div>
                <h3 className="mt-2 text-sm font-semibold text-foreground leading-tight line-clamp-1 group-hover:text-primary transition-colors">
                  {s.title}
                </h3>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
