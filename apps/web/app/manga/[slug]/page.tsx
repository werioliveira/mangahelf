import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { BookOpen, ChevronRight, Crown, Star, Eye, Calendar, Tag, Rss } from "lucide-react";
import { Divider } from "@/components/SectionHeader";
import { SeriesCover } from "@/components/SeriesCover";
import { ChapterListSection } from "@/components/ChapterListSection";
import { FavoriteButton } from "@/components/FavoriteButton";
import { FollowButton } from "@/components/FollowButton";
import { SeriesRating } from "@/components/SeriesRating";
import { SimilarSeries } from "@/components/SimilarSeries";
import { coverUrl, fetchSeriesBySlug, listChaptersBySeries, fetchChapterReads } from "@/lib/api.server";
import SeriesContinueButton from "@/components/SeriesContinueButton";

type Props = { params: Promise<{ slug: string }> };

const STATUS_LABEL: Record<string, string> = {
  ongoing: "Em curso",
  hiatus: "Hiato",
  completed: "Completo",
  cancelled: "Cancelado",
};

const TYPE_LABEL: Record<string, string> = { manga: "Manga", manhwa: "Manhwa", manhua: "Manhua" };

const CATEGORY_ICON: Record<string, any> = {
  genre: Tag,
  content_warning: Tag,
  theme: Tag,
};

function TagBadge({ tag }: { tag: { label: string; color: string; category: string } }) {
  const Icon = CATEGORY_ICON[tag.category] || Tag;
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold rounded-full border" style={{ backgroundColor: `${tag.color}20`, borderColor: `${tag.color}60`, color: tag.color }}>
      <Icon className="h-2.5 w-2.5" />
      {tag.label}
    </span>
  );
}

function GenreBadge({ genre }: { genre: { label: string; color: string } }) {
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold rounded-full border" style={{ backgroundColor: `${genre.color}20`, borderColor: `${genre.color}60`, color: genre.color }}>
      <Tag className="h-2.5 w-2.5" />
      {genre.label}
    </span>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await fetchSeriesBySlug(slug);
  if (!s) return { title: "Título não encontrado" };
  return {
    title: s.title,
    description: s.synopsis,
    openGraph: {
      title: s.title,
      description: s.synopsis,
      images: s.cover_storage_key ? [{ url: coverUrl(s.cover_storage_key)! }] : [],
    },
  };
}

export default async function SeriesPage({ params }: Props) {
  const { slug } = await params;
  const s = await fetchSeriesBySlug(slug);
  if (!s) notFound();

  const chapterList = await listChaptersBySeries(s.id);
  const chapterCount = chapterList?.length ?? 0;
  const cover = s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? null : null;
  const isVip = s.access === "vip_only";
  const status = (s as { status?: string }).status;
  const typeLabel = TYPE_LABEL[String(s.type).toLowerCase()] ?? s.type;

  // Fetch read chapter IDs for the logged-in user
  const readChapterIds = new Set(await fetchChapterReads(s.id));

  return (
    <>
      {/* ───────── HERO ───────── */}
      <section className="relative w-full overflow-hidden">
        <div className="absolute inset-0" aria-hidden="true">
          {cover && (
            <Image
              src={cover}
              alt=""
              fill
              priority
              sizes="100vw"
              className="scale-150 object-cover opacity-20 blur-3xl"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-background/60 via-background/85 to-background" />
          <div className="absolute inset-0 bg-gradient-to-r from-background/80 via-transparent to-background/80" />
        </div>

        <div className="relative mx-auto max-w-[1400px] px-6 pt-6 pb-12">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-8 group"
          >
            <ChevronRight className="w-4 h-4 rotate-180 group-hover:-translate-x-1 transition-transform" />
            Voltar ao início
          </Link>

          <div className="flex flex-col md:flex-row gap-8 md:gap-12">
            {/* Capa */}
            <div className="relative shrink-0 self-start">
              <div className="relative w-52 md:w-64 aspect-cover rounded-2xl overflow-hidden shadow-2xl shadow-black/50 ring-1 ring-white/10">
                <SeriesCover
                  src={cover}
                  title={s.title}
                  priority
                  sizes="(max-width: 640px) 208px, (max-width: 768px) 256px"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                {/* Type badge */}
                <div className="absolute top-3 left-3">
                  <span className="px-2.5 py-1 text-[10px] font-black tracking-widest text-white bg-primary/90 backdrop-blur-sm rounded-lg">
                    {typeLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Informações */}
            <div className="min-w-0 flex-1">
            {isVip && (
              <div className="flex flex-wrap gap-2 mb-3">
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/15 text-violet-400 border border-violet-600/30 px-3 py-1 text-xs font-semibold">
                  <Crown className="h-3 w-3" /> VIP
                </span>
              </div>
            )}

            {s.is_new && (
              <div className="flex flex-wrap gap-2 mb-3">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 text-primary border border-primary/30 px-3 py-1 text-xs font-semibold">
                  Novo
                </span>
              </div>
            )}

            {/* Tags + Generos + seguir/favoritar na mesma linha */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex flex-wrap gap-1.5">
                  {s.tags?.map((tag) => (
                    <TagBadge key={tag.id} tag={tag} />
                  ))}
                  {s.genres?.map((genre) => (
                    <GenreBadge key={genre.id} genre={genre} />
                  ))}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <FollowButton
                    seriesId={s.id}
                    seriesTitle={s.title}
                    seriesSlug={s.slug}
                    seriesCoverStorageKey={s.cover_storage_key ?? undefined}
                  />
                  <FavoriteButton seriesId={s.id} />
                  <Link
                    href={`/rss/series/${s.id}.xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center h-11 w-11 rounded-lg bg-secondary/50 border border-border text-muted-foreground hover:bg-secondary hover:text-foreground hover:border-primary/50 transition-colors"
                    title="Feed RSS desta série"
                    aria-label="Feed RSS desta série"
                  >
                    <Rss className="h-5 w-5" />
                  </Link>
                </div>
              </div>

              <h1 className="font-heading text-3xl md:text-4xl lg:text-5xl font-black text-foreground mb-3 leading-tight">
                {s.title}
              </h1>

              {/* Meta row */}
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-4">
                {status && (
                  <span className={`px-2.5 py-0.5 text-xs font-semibold border rounded-full ${
                    status === "completed" ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" :
                    status === "ongoing" ? "bg-primary/15 text-primary border-primary/30" :
                    status === "hiatus" ? "bg-amber-500/15 text-amber-400 border-amber-500/30" :
                    "bg-secondary text-muted-foreground border-border"
                  }`}>
                    {STATUS_LABEL[status] ?? status}
                  </span>
                )}
              </div>


              {/* Voto do usuário (interativo) */}
              <div className="mb-5">
                <SeriesRating
                  seriesId={s.id}
                  avg={s.rating_avg ?? null}
                  count={s.rating_count ?? null}
                />
              </div>

              {s.synopsis && (
                <p className="text-muted-foreground leading-relaxed text-sm md:text-base mb-7 max-w-2xl">
                  {s.synopsis}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <Divider />

      {/* ───────── STATS ───────── */}
      <section className="relative py-8 md:py-12">
        <div className="mx-auto max-w-[1400px] px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            <StatCard label="Avaliação" value={(s.rating_avg ?? 0).toFixed(1)} icon={Star} iconClass="text-amber-400" bg="bg-amber-500/10 border-amber-500/20" suffix="/5" />
            <StatCard label="Avaliações" value={String(s.rating_count ?? 0)} icon={Eye} iconClass="text-accent" bg="bg-accent/10 border-accent/20" />
            <StatCard label="Capítulos" value={String(chapterCount)} icon={BookOpen} iconClass="text-primary" bg="bg-primary/10 border-primary/20" />
            <StatCard label="Status" value={STATUS_LABEL[status ?? ""] ?? status ?? "—"} icon={Calendar} iconClass="text-emerald-400" bg="bg-emerald-500/10 border-emerald-500/20" isText />
          </div>

            <ChapterListSection
              seriesId={s.id}
              seriesSlug={s.slug}
              readChapterIds={readChapterIds}
            />
        </div>
      </section>

      <SimilarSeries seriesId={s.id} />
    </>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  iconClass,
  bg,
  suffix,
  isText,
}: {
  label: string;
  value: string;
  icon: any;
  iconClass: string;
  bg: string;
  suffix?: string;
  isText?: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 p-4 rounded-xl border ${bg} bg-card`}>
      <div className={`flex items-center justify-center w-9 h-9 rounded-lg ${bg}`}>
        <Icon className={`w-4 h-4 ${iconClass}`} />
      </div>
      <div>
        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">{label}</p>
        <p className="text-sm font-black text-foreground font-heading">
          {value}{suffix}
        </p>
      </div>
    </div>
  );
}