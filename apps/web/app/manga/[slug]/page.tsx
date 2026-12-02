import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { BookOpen, ChevronRight, Clock, Crown, Star, Eye, Calendar, Zap } from "lucide-react";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import { SeriesCover } from "@/components/SeriesCover";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Countdown } from "@/components/Countdown";
import { SeriesRating } from "@/components/SeriesRating";
import { btnPrimary, btnOutline } from "@/lib/ui";
import { coverUrl, fetchSeriesBySlug, listChaptersBySeries } from "@/lib/api.server";
import SeriesContinueButton from "@/components/SeriesContinueButton";

type Props = { params: Promise<{ slug: string }> };

const STATUS_LABEL: Record<string, string> = {
  ongoing: "Em curso",
  hiatus: "Hiato",
  completed: "Completo",
  cancelled: "Cancelado",
};

const TYPE_LABEL: Record<string, string> = { manga: "Manga", manhwa: "Manhwa", manhua: "Manhua" };
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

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

  const chapters = [...((await listChaptersBySeries(s.id)) ?? [])].sort((a, b) => b.number - a.number);
  const latest = chapters[0];
  const first = chapters[chapters.length - 1];
  const cover = s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? null : null;
  const isVip = s.access === "vip_only";
  const status = (s as { status?: string }).status;
  const typeLabel = TYPE_LABEL[String(s.type).toLowerCase()] ?? s.type;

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
              <div className="relative w-52 md:w-64 aspect-[3/4] rounded-2xl overflow-hidden shadow-2xl shadow-black/50 ring-1 ring-white/10">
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
              <div className="flex flex-wrap gap-2 mb-3">
                {isVip && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/15 text-violet-400 border border-violet-600/30 px-3 py-1 text-xs font-semibold">
                    <Crown className="h-3 w-3" /> VIP
                  </span>
                )}
              </div>

              <h1 className="font-heading text-3xl md:text-4xl lg:text-5xl font-black text-foreground mb-3 leading-tight">
                {s.title}
              </h1>

              {/* Meta row */}
              <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-4">
                <span className="flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-primary" />
                  {chapters.length} {chapters.length === 1 ? "capítulo" : "capítulos"}
                </span>
                {latest && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-accent" />
                    Atualizado em {fmtDate(latest.created_at)}
                  </span>
                )}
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

              <div className="flex flex-wrap gap-3">
                {first && latest ? (
                  <SeriesContinueButton slug={s.slug} seriesId={s.id} />
                ) : (
                  <span className="text-sm text-muted-foreground">Sem capítulos publicados</span>
                )}
                <FavoriteButton seriesId={s.id} />
              </div>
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
            <StatCard label="Visualizações" value={String(s.rating_count ?? 0)} icon={Eye} iconClass="text-accent" bg="bg-accent/10 border-accent/20" />
            <StatCard label="Capítulos" value={String(chapters.length)} icon={BookOpen} iconClass="text-primary" bg="bg-primary/10 border-primary/20" />
            <StatCard label="Status" value={STATUS_LABEL[status ?? ""] ?? status ?? "—"} icon={Calendar} iconClass="text-emerald-400" bg="bg-emerald-500/10 border-emerald-500/20" isText />
          </div>

          {/* ───────── LISTA DE CAPÍTULOS ───────── */}
          <div className="bg-card rounded-2xl border border-border overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary/10 border border-primary/20">
                  <BookOpen className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <h2 className="font-heading text-lg font-black text-foreground">LISTA DE CAPÍTULOS</h2>
                  <p className="text-xs text-muted-foreground">{chapters.length} capítulos disponíveis</p>
                </div>
              </div>
            </div>

            <div className="max-h-[520px] overflow-y-auto divide-y divide-border/60">
              {chapters.length > 0 ? (
                chapters.map((c, i) => {
                  const early = c.access === "early" && c.public_at;
                  return (
                    <Link
                      key={c.id}
                      href={`/manga/${s.slug}/capitulos/${c.number}`}
                      className="group flex items-center justify-between px-5 py-3.5 hover:bg-secondary/50 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {i === 0 && (
                          <span className="flex-shrink-0 flex items-center gap-1 px-2 py-0.5 text-[10px] font-black text-accent bg-accent/10 border border-accent/20 rounded-md">
                            <Zap className="w-2.5 h-2.5" />
                            NOVO
                          </span>
                        )}
                        <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                          Capítulo {c.number}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        {early && <Countdown to={c.public_at!} />}
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock className="w-3 h-3" />
                          {fmtDate(c.created_at)}
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground/40 transition-colors group-hover:text-primary" />
                      </div>
                    </Link>
                  );
                })
              ) : (
                <div className="py-12 text-center text-sm text-muted-foreground">
                  Nenhum capítulo publicado ainda.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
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
